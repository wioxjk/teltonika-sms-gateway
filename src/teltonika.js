/**
 * Teltonika device API client.
 * Handles authentication, token refresh, and SMS operations.
 * Self-signed certificate support is enabled by default.
 * 
 * Compatible with RUT9M_R_00.07.24.10 (firmware 7.27) API.
 * Supports both old (/messages) and new (/messages/status) endpoints via configuration.
 */

const axios = require('axios');
const https = require('https');
const { getConfig } = require('./db');
const log   = require('./logger');

// Accept self-signed certificates on the LAN router
const httpsAgent = new https.Agent({ rejectUnauthorized: false });

class TeltonikaClient {
  constructor() {
    this.token        = null;
    this.tokenExpires = null;
    // Shared promise while a login is in-flight; concurrent callers await it
    this._loginPromise = null;
  }

  _baseURL() {
    const ip = getConfig('device_ip');
    if (!ip) throw new Error('Device IP not configured');
    return `https://${ip}/api`;
  }

  _isTokenExpired() {
    if (!this.token || !this.tokenExpires) return true;
    // Consider expired 30 s before actual expiry so we refresh proactively
    return Date.now() >= this.tokenExpires - 30_000;
  }

  /**
   * Get the messages endpoint based on API version configuration.
   * @returns {string} The endpoint path for reading messages
   */
  _getMessagesEndpoint() {
    const apiVersion = (getConfig('device_api_version') || '').toLowerCase();
    // For firmware 7.27 (RUT9M_R_00.07.24.10), use /messages/status
    // For older versions, use /messages
    if (apiVersion === '7.27' || apiVersion === 'new') {
      return '/messages/status';
    }
    return '/messages';
  }

  /**
   * Get the send SMS request body format based on API version.
   * @param {string} number - Recipient phone number
   * @param {string} message - Message text
   * @param {string} modem - Modem identifier
   * @returns {object} Request body
   */
  _getSendSMSBody(number, message, modem) {
    const apiVersion = (getConfig('device_api_version') || '').toLowerCase();
    // For firmware 7.27 (RUT9M_R_00.07.24.10), use { data: {...} } wrapper
    // This is the format that works with the actual device API
    if (apiVersion === '7.27' || apiVersion === 'new') {
      return { data: { number, message, modem } };
    }
    // For older versions, also use { data: {...} } wrapper (default)
    return { data: { number, message, modem } };
  }

  /**
   * Ensure a valid token exists.
   * Only one login attempt runs at a time; concurrent callers await the same promise.
   */
  async _ensureToken() {
    if (!this._isTokenExpired()) return;

    if (!this._loginPromise) {
      this._loginPromise = this.login().finally(() => {
        this._loginPromise = null;
      });
    }

    // All callers await the single in-flight login
    await this._loginPromise;
  }

  async login() {
    const username = getConfig('device_username');
    const password = getConfig('device_password');
    if (!username || !password) throw new Error('Device credentials not configured');

    log.debug('Teltonika', 'Authenticating…');
    const response = await axios.post(
      `${this._baseURL()}/login`,
      { username, password },
      { httpsAgent, timeout: 10_000 }
    );

    const data = response.data?.data || response.data;
    if (!data?.token) {
      throw new Error(`Login failed: ${JSON.stringify(response.data)}`);
    }

    this.token        = data.token;
    const expiresIn   = (data.expires || 250) * 1000;
    this.tokenExpires = Date.now() + expiresIn;

    log.info('Teltonika', `Authenticated, token expires in ${data.expires}s`);
    log.debug('Teltonika', `Token: ${data.token.substring(0, 8)}…`);
  }

  /**
   * Make an authenticated request, retrying once after re-login on 401.
   * @param {string} method
   * @param {string} path
   * @param {object} [data]   - request body (POST/PUT)
   * @param {object} [params] - URL query parameters (GET)
   */
  async _request(method, path, data, params) {
    await this._ensureToken();
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    log.info('Teltonika', `${method} ${this._baseURL()}${path}${qs}`);

    try {
      return await axios({
        method,
        url:     `${this._baseURL()}${path}`,
        data,
        params,
        headers: { Authorization: `Bearer ${this.token}` },
        httpsAgent,
        timeout: 15_000,
      });
    } catch (err) {
      if (err.response) {
        const body = err.response.data;
        const teltonikaCode = body?.errors?.[0]?.code ?? body?.code;
        const teltonikaMsg  = body?.errors?.[0]?.error ?? body?.error;

        if (err.response.status === 403 && teltonikaCode === 120) {
          log.error('Teltonika',
            `Permission denied on ${method} ${path}. `
          );
        } else {
          log.warn('Teltonika', `HTTP ${err.response.status} on ${method} ${path} — code=${teltonikaCode} error="${teltonikaMsg}"`);
        }
      }
      // Token was rejected by the device — force a re-login and retry once
      if (err.response?.status === 401) {
        log.warn('Teltonika', '401 received — token expired on device, re-authenticating…');
        this.token        = null;
        this.tokenExpires = null;
        await this._ensureToken();

        log.debug('Teltonika', `Retrying ${method} ${path}`);
        return axios({
          method,
          url:     `${this._baseURL()}${path}`,
          data,
          params,
          headers: { Authorization: `Bearer ${this.token}` },
          httpsAgent,
          timeout: 15_000,
        });
      }
      throw err;
    }
  }

  /**
   * Send an SMS message.
   * For RUT9M_R_00.07.24.10 (firmware 7.27), uses flat request body.
   * For older firmware, uses { data: {...} } wrapper.
   * @param {string} number  - Recipient phone number (e.g. "+467****4567")
   * @param {string} message - Message text
   * @returns {object} API response data
   */
  async sendSMS(number, message) {
    const modem = getConfig('device_modem') || '1-1';
    log.info('Teltonika', `Sending SMS to ${number} via modem ${modem}`);
    const body = this._getSendSMSBody(number, message, modem);
    const response = await this._request('POST', '/messages/actions/send', body);
    log.debug('Teltonika', 'Send response:', JSON.stringify(response.data));
    return response.data;
  }

  /**
   * Read all SMS messages stored on the device.
   * For RUT9M_R_00.07.24.10 (firmware 7.27), uses /messages/status endpoint.
   * For older firmware, uses /messages endpoint.
   * @returns {Array} Array of message objects
   */
  async readMessages() {
    const modem = getConfig('device_modem') || '1-1';
    const endpoint = this._getMessagesEndpoint();
    log.debug('Teltonika', `Reading messages for modem ${modem} from ${endpoint}`);
    const response = await this._request('GET', endpoint, undefined, { modem });
    const raw = response.data;

    // The API may return { data: [...] } or { data: { messages: [...] } } or plain array
    let messages = [];
    if (Array.isArray(raw)) {
      messages = raw;
    } else if (Array.isArray(raw?.data)) {
      messages = raw.data;
    } else if (Array.isArray(raw?.data?.messages)) {
      messages = raw.data.messages;
    } else if (raw?.data) {
      messages = Object.values(raw.data).filter(Array.isArray)[0] || [];
    }

    // Log warning if we received an unexpected response format
    if (messages.length === 0 && raw && typeof raw === 'object') {
      log.warn('Teltonika', 'Unexpected message response format:', JSON.stringify(raw).substring(0, 200));
    }

    return messages.map(m => ({
      id:     String(m.id ?? m.index ?? ''),
      sender: m.sender || m.number || m.from || '',
      text:   m.text   || m.message || m.body || '',
      date:   m.date   || m.timestamp || m.created_at || '',
      read:   !!m.read,
      type:   m.type   || (m.direction === 'out' ? 'sent' : 'inbox'),
    }));
  }

  /**
   * Test connectivity to the device.
   * @returns {object} Connection test result with API version info
   */
  async testConnection() {
    try {
      this.token        = null;
      this.tokenExpires = null;
      await this.login();
      
      const apiVersion = getConfig('device_api_version') || 'unknown';
      const endpoint = this._getMessagesEndpoint();
      
      log.info('Teltonika', `Connected successfully. API version: ${apiVersion}, Messages endpoint: ${endpoint}`);
      return { 
        success: true, 
        api_version: apiVersion,
        messages_endpoint: endpoint
      };
    } catch (err) {
      log.error('Teltonika', 'Connection test failed:', err.message);
      return { 
        success: false, 
        error: err.message,
        api_version: getConfig('device_api_version') || 'unknown'
      };
    }
  }

  /**
   * Get SIM switch status for all modems or a specific modem.
   * @param {string} [modemId] - Optional modem identifier (e.g., '1-1')
   * @returns {object} SIM switch status
   */
  async getSIMStatus(modemId) {
    const path = modemId ? `/sim_switch/status/${modemId}` : '/sim_switch/status';
    log.debug('Teltonika', `Getting SIM switch status${modemId ? ` for modem ${modemId}` : ''}`);
    const response = await this._request('GET', path);
    return response.data;
  }

  /**
   * Get SIM switch configuration for all modems or a specific modem.
   * @param {string} [modemId] - Optional modem identifier
   * @returns {object} SIM switch configuration
   */
  async getSIMConfig(modemId) {
    const path = modemId ? `/sim_switch/config/${modemId}` : '/sim_switch/config';
    log.debug('Teltonika', `Getting SIM switch config${modemId ? ` for modem ${modemId}` : ''}`);
    const response = await this._request('GET', path);
    return response.data;
  }

  /**
   * Update SIM switch configuration for all modems or a specific modem.
   * @param {string} [modemId] - Optional modem identifier
   * @param {object} config - Configuration to update
   * @returns {object} Update response
   */
  async updateSIMConfig(modemId, config) {
    const path = modemId ? `/sim_switch/config/${modemId}` : '/sim_switch/config';
    log.debug('Teltonika', `Updating SIM switch config${modemId ? ` for modem ${modemId}` : ''}`);
    const response = await this._request('PUT', path, config);
    return response.data;
  }

  /**
   * Get SIM switch operation log for all modems or a specific modem.
   * @param {string} [modemId] - Optional modem identifier
   * @returns {object} SIM switch log
   */
  async getSIMLog(modemId) {
    const path = modemId ? `/sim_switch/log/${modemId}` : '/sim_switch/log';
    log.debug('Teltonika', `Getting SIM switch log${modemId ? ` for modem ${modemId}` : ''}`);
    const response = await this._request('GET', path);
    return response.data;
  }

  /**
   * Switch SIM card on a specific modem.
   * For RUT9M_R_00.07.24.10, this updates the SIM switch configuration.
   * @param {string} modemId - Modem identifier (e.g., '1-1')
   * @param {string} simSlot - SIM slot to switch to (e.g., 'sim1', 'sim2')
   * @returns {object} Switch response
   */
  async switchSIM(modemId, simSlot) {
    const modem = modemId || getConfig('device_modem') || '1-1';
    log.info('Teltonika', `Switching ${modem} to SIM slot ${simSlot}`);
    
    // For firmware 7.27, we need to update the SIM switch configuration
    // The exact format depends on the device, but typically we set the active SIM
    const config = { data: { active_sim: simSlot } };
    
    const response = await this.updateSIMConfig(modem, config);
    log.debug('Teltonika', 'SIM switch response:', JSON.stringify(response));
    return response;
  }

  /**
   * Get current active SIM for a modem.
   * @param {string} [modemId] - Optional modem identifier
   * @returns {object} Current SIM information
   */
  async getActiveSIM(modemId) {
    const modem = modemId || getConfig('device_modem') || '1-1';
    const status = await this.getSIMStatus(modem);
    return status;
  }
}

// Singleton instance
const client = new TeltonikaClient();

module.exports = client;
