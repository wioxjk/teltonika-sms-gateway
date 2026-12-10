# Teltonika SMS Gateway

A web-based SMS gateway middleware for Teltonika routers (RUT901, RUT955, etc.) that provides a REST API for sending and receiving SMS messages, with support for SIM card switching and device monitoring.

## Features

### Core SMS Functionality
- **Send SMS** - Send text messages to any phone number
- **Receive SMS** - Poll device for incoming messages and store them locally
- **Message History** - View sent and received messages with timestamps
- **Webhook Support** - Receive incoming SMS via webhooks to external applications

### Device Management
- **SIM Switch** - Switch between SIM cards on dual-SIM devices
- **SIM Status** - Check which SIM is currently active
- **SIM Configuration** - View and update SIM switch settings
- **SIM Log** - View SIM switch operation history

### API
- RESTful JSON API
- Authentication via session cookies or API tokens
- Web-based administration interface
- Real-time message polling

## Tested Devices & Firmware

| Device | Firmware | API Version | Status |
|--------|----------|-------------|--------|
| RUT901 | RUT9M_R_00.07.24.10 | 7.27 | ✅ Fully tested |

> **Note:** The gateway is designed to work with Teltonika devices running firmware 7.x. Older firmware versions may require configuration adjustments.

## Quick Start

### Prerequisites
- Node.js 22.5+ (required for built-in `node:sqlite` module)
- A Teltonika router with SMS capability
- Network access to the router

### Installation

```bash
# Clone the repository
git clone https://github.com/wioxjk/teltonika-sms-gateway.git
cd teltonika-sms-gateway

# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env
# Edit .env with your device settings

# Start the server
node server.js
```

### Configuration

Set these environment variables or configure via the web UI:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3000 | Server port |
| `DEVICE_IP` | - | Teltonika device IP address |
| `DEVICE_USERNAME` | admin | Device username |
| `DEVICE_PASSWORD` | - | Device password |
| `DEVICE_MODEM` | 1-1 | Modem identifier (e.g., 1-1, 1-2) |
| `DEVICE_API_VERSION` | 7.27 | API version (7.27 for firmware 7.27) |
| `POLL_INTERVAL` | 30 | SMS polling interval in seconds |
| `ADMIN_USERNAME` | admin | Admin username for web UI |
| `ADMIN_PASSWORD` | changeme | Admin password for web UI |
| `SESSION_SECRET` | - | Session secret (change this!) |

### Usage

#### Send an SMS

```bash
curl -X POST http://localhost:3000/api/sms/send \
  -H "Content-Type: application/json" \
  -d '{"number": "+46701234567", "message": "Hello from Teltonika SMS Gateway"}'
```

#### List Messages

```bash
curl http://localhost:3000/api/sms/messages
```

#### Switch SIM Card

```bash
curl -X POST http://localhost:3000/api/sim/switch \
  -H "Content-Type: application/json" \
  -d '{"modem_id": "1-1", "sim_slot": "sim1"}'
```

#### Get SIM Status

```bash
curl http://localhost:3000/api/sim/status?modem_id=1-1
```

## API Documentation

### Authentication

All API endpoints require authentication. Use one of:
- Session cookie (login via web UI or `/api/auth/login`)
- API token (create via web UI, pass as `Authorization: Bearer <token>`)

### Endpoints

#### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/login` | Login with username/password |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/auth/me` | Get current user info |

#### SMS
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/sms/send` | Send an SMS |
| GET | `/api/sms/messages` | List all messages |
| GET | `/api/sms/messages/sent` | List sent messages |
| GET | `/api/sms/messages/received` | List received messages |
| POST | `/api/sms/poll` | Trigger immediate poll |

#### Configuration
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/config` | Get device configuration |
| PUT | `/api/config` | Update device configuration |
| POST | `/api/config/test` | Test device connection |

#### SIM Switch
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/sim/status` | Get SIM switch status |
| GET | `/api/sim/config` | Get SIM switch configuration |
| PUT | `/api/sim/config` | Update SIM switch configuration |
| GET | `/api/sim/log` | Get SIM switch operation log |
| POST | `/api/sim/switch` | Switch SIM card |
| GET | `/api/sim/active` | Get current active SIM |

#### API Tokens
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tokens` | List API tokens |
| POST | `/api/tokens` | Create new API token |
| DELETE | `/api/tokens/:id` | Delete API token |

#### Webhooks
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/webhooks` | List webhooks |
| POST | `/api/webhooks` | Create webhook |
| PUT | `/api/webhooks/:id` | Update webhook |
| DELETE | `/api/webhooks/:id` | Delete webhook |

## Web Interface

Access the web interface at `http://localhost:3000` (or your configured port).

Features:
- View and send SMS messages
- Configure device settings
- Manage API tokens
- Configure webhooks
- View system status
- Switch SIM cards

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   External App   │────▶│  SMS Gateway     │────▶│  Teltonika      │
│   (Webhook)      │     │  (Node.js)       │     │  Router         │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                      │
                                      ▼
                              ┌─────────────────┐
                              │   SQLite DB      │
                              │  (Local Storage) │
                              └─────────────────┘
```

## Security

- All communications with the Teltonika device use HTTPS
- Self-signed certificates are accepted (for LAN devices)
- Session cookies are HTTP-only and secure
- API tokens can be created and revoked
- Passwords are hashed with bcrypt

## Troubleshooting

### Device Connection Issues

1. **401 Unauthorized**: Check device credentials (`DEVICE_USERNAME`, `DEVICE_PASSWORD`)
2. **Connection timeout**: Verify device IP and network connectivity
3. **404 Not Found**: Check `DEVICE_API_VERSION` setting

### SMS Sending Issues

1. **No SIM card**: Check SIM is inserted and unlocked
2. **No signal**: Check modem signal strength via `/api/sim/status`
3. **SMS limit reached**: Some carriers have daily SMS limits

### Common Solutions

- **Verify credentials**: Test with `curl -k -X POST https://<device-ip>/api/login -d '{"username":"admin","password":"***"}'`
- **Check API version**: Try both `7.27` and `new` for `DEVICE_API_VERSION`
- **Test connection**: Use `/api/config/test` endpoint
- **Enable debug logging**: Set `LOG_LEVEL=DEBUG` for detailed logs

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Database & Backup

### Storage Location

All application data is stored in a local SQLite database:

- **Default location:** `./data/sms-gateway.db` (relative to the application root)
- **Custom location:** Set `DB_PATH` environment variable to specify a different path

### What's Stored

| Data Type | Table | Description |
|-----------|-------|-------------|
| Device Configuration | `config` | Device IP, username, password, modem settings, API version |
| Admin Users | `admins` | Web UI admin credentials (passwords are hashed) |
| API Tokens | `api_tokens` | API authentication tokens for external applications |
| Webhooks | `webhooks` | Webhook configurations (URL, phone number, template) |
| SMS Messages | `messages` | Sent and received SMS messages with timestamps |

### Backup

#### Manual Backup

```bash
# Create a backup of the database file
cp ./data/sms-gateway.db ./backups/sms-gateway-$(date +%Y%m%d-%H%M%S).db

# Or use sqlite3 to create a dump
sqlite3 ./data/sms-gateway.db ".dump" > ./backups/sms-gateway-$(date +%Y%m%d-%H%M%S).sql
```

#### Automated Backup Script

```bash
#!/bin/bash
# backup.sh - Backup SMS Gateway database

BACKUP_DIR="./backups"
DATE=$(date +%Y%m%d-%H%M%S)
DB_FILE="./data/sms-gateway.db"

mkdir -p "$BACKUP_DIR"
cp "$DB_FILE" "$BACKUP_DIR/sms-gateway-$DATE.db"

# Keep only last 30 backups
ls -t "$BACKUP_DIR"/sms-gateway-*.db | tail -n +31 | xargs rm -f 2>/dev/null

echo "Backup created: $BACKUP_DIR/sms-gateway-$DATE.db"
```

Run this script periodically via cron:
```bash
# Add to crontab (runs daily at 2 AM)
0 2 * * * /path/to/backup.sh
```

### Restore

#### From Database File

```bash
# Stop the server
pkill -f "node server.js"

# Restore the database file
cp ./backups/sms-gateway-20241209-120000.db ./data/sms-gateway.db

# Start the server
node server.js
```

#### From SQL Dump

```bash
# Stop the server
pkill -f "node server.js"

# Restore from SQL dump
sqlite3 ./data/sms-gateway.db < ./backups/sms-gateway-20241209-120000.sql

# Start the server
node server.js
```

### Database Schema

The database uses the following tables:

```sql
-- Device configuration
CREATE TABLE config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Admin users
CREATE TABLE admins (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  username   TEXT NOT NULL UNIQUE,
  password   TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- API tokens
CREATE TABLE api_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  token      TEXT NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Webhooks
CREATE TABLE webhooks (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  token            TEXT NOT NULL UNIQUE,
  phone_number     TEXT NOT NULL,
  message_template TEXT NOT NULL DEFAULT '{{msg}}',
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT DEFAULT (datetime('now'))
);

-- SMS messages
CREATE TABLE messages (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  direction     TEXT NOT NULL,
  phone_number  TEXT NOT NULL,
  message       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',
  device_msg_id TEXT,
  created_at    TEXT DEFAULT (datetime('now'))
);
```

> **Note:** When restoring a database, ensure the server is stopped to prevent corruption. The database file is locked while the server is running.


## Acknowledgments

- [Teltonika Networks](https://teltonika-networks.com/) for the API
- [Express.js](https://expressjs.com/) for the web framework
- [SQLite](https://sqlite.org/) for the embedded database
