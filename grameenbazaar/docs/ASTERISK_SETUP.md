# Asterisk Integration Setup Guide

## Overview

This guide explains how to set up Asterisk PBX integration with the Grameen Bazar Support Dashboard. The integration enables incoming/outgoing call management, call history tracking, and customer information display during calls.

## Prerequisites

### System Requirements
- **Asterisk 18+** (with ARI enabled)
- **Node.js 16+** for the React application
- **MySQL/MariaDB** for CDR (Call Detail Records)
- **Linux/Unix environment** (recommended)

### Network Requirements
- **Port 8088**: Asterisk HTTP/WebSocket interface
- **Port 8089**: Asterisk HTTPS/WSS interface (production)
- **Port 5060**: SIP signaling (if using SIP trunks)
- **Ports 10000-20000**: RTP media (configurable)

## Asterisk Installation

### Ubuntu/Debian
```bash
# Install dependencies
sudo apt update
sudo apt install -y build-essential wget libssl-dev libncurses-dev \
  libnewt-dev libxml2-dev linux-headers-$(uname -r) libsqlite3-dev \
  uuid-dev libjansson-dev

# Download and compile Asterisk
cd /usr/src
sudo wget http://downloads.asterisk.org/pub/telephony/asterisk/asterisk-18-current.tar.gz
sudo tar -xzf asterisk-18-current.tar.gz
cd asterisk-18*/

# Configure build
sudo ./configure --with-jansson-bundled

# Select modules (enable ARI and WebSocket support)
sudo make menuselect
# Navigate to: Core Sound Packages → Select your language
# Navigate to: Add-ons → Select res_ari_*
# Navigate to: Resource Modules → Select res_http_websocket

# Compile and install
sudo make && sudo make install
sudo make samples
sudo make config
```

### CentOS/RHEL
```bash
# Install EPEL repository
sudo yum install -y epel-release

# Install dependencies
sudo yum groupinstall -y "Development Tools"
sudo yum install -y wget openssl-devel ncurses-devel \
  newt-devel libxml2-devel kernel-devel sqlite-devel \
  libuuid-devel jansson-devel

# Follow same compilation steps as Ubuntu
```

## Asterisk Configuration

### 1. HTTP/ARI Configuration (`/etc/asterisk/http.conf`)
```ini
[general]
enabled=yes
bindaddr=0.0.0.0
bindport=8088
prefix=asterisk
enablestatic=yes

; For production, use HTTPS
;tlsenable=yes
;tlsbindaddr=0.0.0.0:8089
;tlscertfile=/etc/asterisk/asterisk.pem
;tlsprivatekey=/etc/asterisk/asterisk.key
```

### 2. ARI Configuration (`/etc/asterisk/ari.conf`)
```ini
[general]
enabled=yes
pretty=yes
allowed_origins=*

; Development user
[admin]
type=user
read_only=no
password=amp111

; Production user (use strong password)
[grameen-support]
type=user
read_only=no
password=SecurePassword123!
```

### 3. Manager Configuration (`/etc/asterisk/manager.conf`)
```ini
[general]
enabled=yes
port=5038
bindaddr=0.0.0.0

[admin]
secret=amp111
deny=0.0.0.0/0.0.0.0
permit=127.0.0.1/255.255.255.0
permit=192.168.1.0/255.255.255.0
read=system,call,log,verbose,command,agent,user,config
write=system,call,log,verbose,command,agent,user,config
```

### 4. SIP Configuration (`/etc/asterisk/pjsip.conf`)
```ini
[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0

[transport-tcp]
type=transport
protocol=tcp
bind=0.0.0.0

; Trunk configuration (example for SIP provider)
[trunk]
type=endpoint
transport=transport-udp
context=from-trunk
disallow=all
allow=ulaw
allow=alaw
allow=g729
aors=trunk

[trunk]
type=aor
contact=sip:your-provider.com

[trunk]
type=identify
endpoint=trunk
match=your-provider-ip

; Support agent endpoints
[support-101]
type=endpoint
transport=transport-udp
context=internal
disallow=all
allow=ulaw
allow=alaw
auth=support-101
aors=support-101

[support-101]
type=auth
auth_type=userpass
password=secure-password-101
username=support-101

[support-101]
type=aor
max_contacts=1
```

### 5. Dialplan Configuration (`/etc/asterisk/extensions.conf`)
```ini
[general]
static=yes
writeprotect=no

[globals]
CONSOLE=Console/dsp
IAXINFO=guest
TRUNK=PJSIP/trunk

; Internal context for support agents
[internal]
exten => 101,1,Dial(PJSIP/support-101,20)
exten => 102,1,Dial(PJSIP/support-102,20)
exten => 103,1,Dial(PJSIP/support-103,20)

; Queue extensions
exten => 201,1,Queue(support-queue)
exten => 202,1,Queue(urgent-queue)

; External incoming calls
[from-trunk]
exten => _01XXXXXXXXX,1,Set(CALLERID(name)=Customer)
same => n,Stasis(grameen-support,incoming)
same => n,Hangup()

; Outgoing calls
[from-internal]
exten => _01XXXXXXXXX,1,Set(CALLERID(num)=01700000000)
same => n,Set(CALLERID(name)=Grameen Support)
same => n,Dial(${TRUNK}/${EXTEN})
same => n,Hangup()
```

### 6. Queue Configuration (`/etc/asterisk/queues.conf`)
```ini
[general]
persistentmembers=yes
autofill=yes
shared_lastcall=yes

[support-queue]
strategy=rrmemory
timeout=30
retry=5
maxlen=20
announce=queue-support-announce
joinempty=yes
leavewhenempty=no
member=PJSIP/support-101
member=PJSIP/support-102
member=PJSIP/support-103

[urgent-queue]
strategy=linear
timeout=15
retry=3
maxlen=10
announce=queue-urgent-announce
joinempty=yes
leavewhenempty=no
member=PJSIP/support-101
member=PJSIP/support-102
```

## CDR Database Setup

### 1. Install MySQL/MariaDB
```bash
# Ubuntu/Debian
sudo apt install -y mysql-server

# CentOS/RHEL
sudo yum install -y mariadb-server mariadb
sudo systemctl start mariadb
sudo systemctl enable mariadb
```

### 2. Create CDR Database
```sql
CREATE DATABASE asteriskcdrdb;
CREATE USER 'asterisk'@'localhost' IDENTIFIED BY 'asterisk123';
GRANT ALL PRIVILEGES ON asteriskcdrdb.* TO 'asterisk'@'localhost';
FLUSH PRIVILEGES;

USE asteriskcdrdb;

CREATE TABLE cdr (
  calldate datetime NOT NULL default '0000-00-00 00:00:00',
  clid varchar(80) NOT NULL default '',
  src varchar(80) NOT NULL default '',
  dst varchar(80) NOT NULL default '',
  dcontext varchar(80) NOT NULL default '',
  channel varchar(80) NOT NULL default '',
  dstchannel varchar(80) NOT NULL default '',
  lastapp varchar(80) NOT NULL default '',
  lastdata varchar(80) NOT NULL default '',
  duration int(11) NOT NULL default '0',
  billsec int(11) NOT NULL default '0',
  disposition varchar(45) NOT NULL default '',
  amaflags int(11) NOT NULL default '0',
  accountcode varchar(20) NOT NULL default '',
  uniqueid varchar(32) NOT NULL default '',
  userfield varchar(255) NOT NULL default '',
  sequence int(11) NOT NULL auto_increment,
  PRIMARY KEY (sequence),
  KEY calldate (calldate),
  KEY dst (dst),
  KEY src (src),
  KEY uniqueid (uniqueid)
);
```

### 3. Configure CDR in Asterisk (`/etc/asterisk/cdr_mysql.conf`)
```ini
[global]
hostname=localhost
dbname=asteriskcdrdb
table=cdr
password=asterisk123
user=asterisk
port=3306
```

## Application Configuration

### 1. Environment Variables
Create a `.env` file in your project root:

```env
# Development
NODE_ENV=development

# Production Asterisk Configuration
ASTERISK_HOST=pbx.grameenbazar.com
ASTERISK_PORT=8088
ASTERISK_USERNAME=grameen-support
ASTERISK_SECRET=SecurePassword123!
DEFAULT_CALLER_ID=01700000000

# CDR Database Configuration
CDR_DB_HOST=db.grameenbazar.com
CDR_DB_PORT=3306
CDR_DB_USERNAME=asterisk
CDR_DB_PASSWORD=your-secure-password
CDR_DB_NAME=asteriskcdrdb
```

### 2. Update Configuration
Modify `src/config/asterisk.js` with your specific settings:

```javascript
const production = {
  asterisk: {
    host: process.env.ASTERISK_HOST || 'your-asterisk-server.com',
    port: parseInt(process.env.ASTERISK_PORT) || 8088,
    username: process.env.ASTERISK_USERNAME || 'your-username',
    secret: process.env.ASTERISK_SECRET || 'your-password',
    // ... other settings
  }
};
```

## Security Considerations

### 1. Firewall Configuration
```bash
# Ubuntu/Debian (ufw)
sudo ufw allow 8088/tcp  # Asterisk HTTP
sudo ufw allow 8089/tcp  # Asterisk HTTPS
sudo ufw allow 5060/udp  # SIP
sudo ufw allow 10000:20000/udp  # RTP

# CentOS/RHEL (firewalld)
sudo firewall-cmd --permanent --add-port=8088/tcp
sudo firewall-cmd --permanent --add-port=8089/tcp
sudo firewall-cmd --permanent --add-port=5060/udp
sudo firewall-cmd --permanent --add-port=10000-20000/udp
sudo firewall-cmd --reload
```

### 2. SSL/TLS Setup (Production)
```bash
# Generate self-signed certificate (for testing)
sudo openssl req -new -x509 -days 365 -nodes \
  -out /etc/asterisk/asterisk.pem \
  -keyout /etc/asterisk/asterisk.key

# Set proper permissions
sudo chown asterisk:asterisk /etc/asterisk/asterisk.*
sudo chmod 600 /etc/asterisk/asterisk.key
```

### 3. Secure Passwords
- Use strong passwords for ARI users
- Enable fail2ban for SSH and Asterisk
- Regularly update Asterisk and system packages
- Use VPN for remote access

## Testing the Integration

### 1. Start Services
```bash
# Start Asterisk
sudo systemctl start asterisk
sudo systemctl enable asterisk

# Start your React application
npm start
```

### 2. Verify Connections
```bash
# Check Asterisk status
sudo asterisk -r
CLI> ari show apps
CLI> http show status
CLI> core show channels

# Test ARI connectivity
curl -u admin:amp111 http://localhost:8088/ari/asterisk/info
```

### 3. Test Call Flow
1. Register a SIP client (like Zoiper) with extension 101
2. Make a test call to your DID number
3. Verify the call appears in the dashboard
4. Test answer, hold, transfer, and hangup functions

## Troubleshooting

### Common Issues

#### 1. WebSocket Connection Failed
```bash
# Check if HTTP server is running
sudo asterisk -r
CLI> http show status

# Verify user permissions
CLI> ari show users

# Check firewall
sudo netstat -tlnp | grep 8088
```

#### 2. No Incoming Calls
```bash
# Verify trunk registration
CLI> pjsip show endpoints
CLI> pjsip show registrations

# Check dialplan
CLI> dialplan show from-trunk
```

#### 3. Audio Issues
```bash
# Check RTP configuration
CLI> rtp show settings

# Verify codec support
CLI> core show codecs
```

### Log Files
- **Asterisk logs**: `/var/log/asterisk/`
- **Full log**: `/var/log/asterisk/full`
- **Queue log**: `/var/log/asterisk/queue_log`
- **CDR**: Check MySQL table or CSV files

### Debug Commands
```bash
# Enable debug logging
CLI> core set verbose 10
CLI> core set debug 10
CLI> ari set debug all

# Monitor specific modules
CLI> module show like res_ari
CLI> module show like res_http_websocket
```

## Performance Optimization

### 1. Asterisk Tuning
```ini
# /etc/asterisk/asterisk.conf
[options]
maxfiles=65536
maxload=0.9
cache_record_files=yes
record_cache_dir=/tmp
```

### 2. Database Optimization
```sql
-- Add indexes for better performance
CREATE INDEX idx_calldate_src ON cdr (calldate, src);
CREATE INDEX idx_disposition ON cdr (disposition);

-- Archive old records
CREATE TABLE cdr_archive LIKE cdr;
INSERT INTO cdr_archive SELECT * FROM cdr WHERE calldate < DATE_SUB(NOW(), INTERVAL 1 YEAR);
DELETE FROM cdr WHERE calldate < DATE_SUB(NOW(), INTERVAL 1 YEAR);
```

### 3. System Resources
```bash
# Increase file limits
echo "asterisk soft nofile 65536" >> /etc/security/limits.conf
echo "asterisk hard nofile 65536" >> /etc/security/limits.conf

# Optimize network settings
echo "net.core.rmem_max = 16777216" >> /etc/sysctl.conf
echo "net.core.wmem_max = 16777216" >> /etc/sysctl.conf
```

## Support and Maintenance

### Regular Maintenance Tasks
1. **Weekly**: Review call logs and quality metrics
2. **Monthly**: Update security patches
3. **Quarterly**: Backup configuration and CDR data
4. **Annually**: Review and update SIP trunk contracts

### Backup Strategy
```bash
# Backup Asterisk configuration
sudo tar -czf asterisk-config-$(date +%Y%m%d).tar.gz /etc/asterisk/

# Backup CDR database
mysqldump -u asterisk -p asteriskcdrdb > cdr-backup-$(date +%Y%m%d).sql
```

### Monitoring
- Set up monitoring for Asterisk service status
- Monitor SIP trunk registration status
- Track call quality metrics (MOS scores)
- Monitor disk space for recordings and logs

For additional support or questions, please refer to the official Asterisk documentation at https://www.asterisk.org/documentation/ or contact the development team. 