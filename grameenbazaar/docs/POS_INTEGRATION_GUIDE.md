# POS System Hardware Integration Guide

## Overview
This guide explains how to integrate the web-based POS system with various hardware devices including barcode scanners, receipt printers, cash drawers, and payment terminals.

## 1. Barcode Scanner Integration

### Method A: USB/Serial Barcode Scanner (Recommended)
Most barcode scanners work as keyboard emulators and are the easiest to integrate.

#### Setup Instructions:
1. **Connect Scanner**: Plug USB barcode scanner into computer
2. **Configure Scanner**: Most scanners work out-of-the-box
3. **Test Scanner**: Scan any barcode - it should appear as typed text

#### Implementation:
```javascript
// Already implemented in SalesPage.js
// The scanner automatically "types" the barcode
// We listen for Enter key to detect complete barcode
```

#### Scanner Configuration Options:
- **Suffix**: Configure scanner to add Enter key after barcode
- **Prefix**: Some scanners can add prefix characters
- **Speed**: Adjust scan speed if needed

### Method B: Bluetooth Barcode Scanner
For wireless operation.

#### Setup:
1. Pair scanner with computer via Bluetooth
2. Scanner appears as keyboard device
3. Same implementation as USB scanner

### Method C: Web Serial API (Advanced)
For direct serial communication.

```javascript
// Example Web Serial API implementation
async function connectBarcodeScanner() {
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    
    const reader = port.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      
      const barcode = new TextDecoder().decode(value);
      handleBarcodeScanned(barcode.trim());
    }
  } catch (error) {
    console.error('Serial connection failed:', error);
  }
}
```

## 2. Receipt Printer Integration

### Method A: ESC/POS Network Printer
Most common for web applications.

#### Setup:
1. Connect printer to network (WiFi/Ethernet)
2. Note printer IP address
3. Install printer drivers on server

#### Implementation:
```javascript
// Receipt printing service
class ReceiptPrinter {
  constructor(printerIP, printerPort = 9100) {
    this.printerIP = printerIP;
    this.printerPort = printerPort;
  }

  async printReceipt(saleData) {
    const receipt = this.generateReceipt(saleData);
    
    try {
      const response = await fetch(`http://${this.printerIP}:${this.printerPort}/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receipt })
      });
      
      if (!response.ok) throw new Error('Print failed');
      return true;
    } catch (error) {
      console.error('Printing error:', error);
      return false;
    }
  }

  generateReceipt(saleData) {
    return `
      =================================
      Grameen Bazar - POS Receipt
      =================================
      Date: ${new Date().toLocaleString()}
      Receipt #: ${saleData.receiptNumber}
      =================================
      ${saleData.items.map(item => 
        `${item.name}\n${item.quantity} x ৳${item.price} = ৳${item.quantity * item.price}`
      ).join('\n')}
      =================================
      Subtotal: ৳${saleData.total}
      Discount: ৳${saleData.discount}
      Total: ৳${saleData.finalAmount}
      Payment: ${saleData.paymentMethod}
      =================================
      Thank you for shopping!
      =================================
    `;
  }
}
```

### Method B: USB Printer with Electron
For desktop applications.

```javascript
// Electron main process
const { app, BrowserWindow } = require('electron');
const escpos = require('escpos');

app.whenReady().then(() => {
  // Find USB printer
  const device = new escpos.USB();
  const printer = new escpos.Printer(device);
  
  // Print receipt
  printer
    .font('a')
    .align('ct')
    .style('b')
    .size(1, 1)
    .text('Grameen Bazar')
    .text('POS Receipt')
    .drawLine()
    .print();
});
```

## 3. Cash Drawer Integration

### Method A: Network Cash Drawer
```javascript
class CashDrawer {
  constructor(drawerIP, drawerPort = 9100) {
    this.drawerIP = drawerIP;
    this.drawerPort = drawerPort;
  }

  async openDrawer() {
    try {
      const response = await fetch(`http://${this.drawerIP}:${this.drawerPort}/open`, {
        method: 'POST'
      });
      
      if (!response.ok) throw new Error('Drawer open failed');
      return true;
    } catch (error) {
      console.error('Cash drawer error:', error);
      return false;
    }
  }
}
```

### Method B: USB Cash Drawer
```javascript
// Using Web Serial API
async function openCashDrawer() {
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    
    const writer = port.writable.getWriter();
    const openCommand = new Uint8Array([0x1B, 0x70, 0x00, 0x19, 0xFA]); // ESC p command
    await writer.write(openCommand);
    writer.releaseLock();
  } catch (error) {
    console.error('Cash drawer error:', error);
  }
}
```

## 4. Payment Terminal Integration

### Method A: Payment Gateway API
```javascript
class PaymentTerminal {
  constructor(terminalConfig) {
    this.config = terminalConfig;
  }

  async processPayment(amount, paymentMethod) {
    try {
      const response = await fetch('/api/payment/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          paymentMethod,
          terminalId: this.config.terminalId
        })
      });
      
      const result = await response.json();
      return result.success;
    } catch (error) {
      console.error('Payment error:', error);
      return false;
    }
  }
}
```

### Method B: Direct Terminal Communication
```javascript
// For specific terminal models
class IngenicoTerminal {
  async processCardPayment(amount) {
    // Terminal-specific implementation
    const terminal = new IngenicoDevice();
    return await terminal.processTransaction(amount);
  }
}
```

## 5. Complete POS Integration Example

```javascript
// POS Hardware Manager
class POSHardwareManager {
  constructor(config) {
    this.barcodeScanner = new BarcodeScanner();
    this.receiptPrinter = new ReceiptPrinter(config.printerIP);
    this.cashDrawer = new CashDrawer(config.drawerIP);
    this.paymentTerminal = new PaymentTerminal(config.terminalConfig);
  }

  async processSale(saleData) {
    try {
      // 1. Process payment
      const paymentSuccess = await this.paymentTerminal.processPayment(
        saleData.finalAmount, 
        saleData.paymentMethod
      );
      
      if (!paymentSuccess) {
        throw new Error('Payment failed');
      }

      // 2. Open cash drawer (for cash payments)
      if (saleData.paymentMethod === 'cash') {
        await this.cashDrawer.openDrawer();
      }

      // 3. Print receipt
      await this.receiptPrinter.printReceipt(saleData);

      // 4. Update inventory
      await this.updateInventory(saleData.items);

      return { success: true, message: 'Sale completed successfully' };
    } catch (error) {
      console.error('Sale processing error:', error);
      return { success: false, message: error.message };
    }
  }

  async updateInventory(items) {
    // Update stock levels after sale
    for (const item of items) {
      await fetch(`/api/inventory/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: item.id,
          quantity: -item.quantity // Reduce stock
        })
      });
    }
  }
}
```

## 6. Security Considerations

### Network Security
- Use HTTPS for all network communications
- Implement proper authentication for hardware access
- Use VPN for remote POS systems

### Data Security
- Encrypt sensitive payment data
- Implement proper session management
- Regular security audits

### Physical Security
- Secure hardware connections
- Implement access controls
- Regular hardware maintenance

## 7. Troubleshooting

### Common Issues:
1. **Scanner not working**: Check USB connection and drivers
2. **Printer offline**: Verify network connection and IP address
3. **Payment terminal errors**: Check terminal configuration and network
4. **Cash drawer not opening**: Verify power and connection

### Debug Tools:
```javascript
// Hardware status checker
class HardwareStatusChecker {
  async checkAllDevices() {
    const status = {
      barcodeScanner: await this.checkScanner(),
      printer: await this.checkPrinter(),
      cashDrawer: await this.checkCashDrawer(),
      paymentTerminal: await this.checkPaymentTerminal()
    };
    
    console.log('Hardware Status:', status);
    return status;
  }
}
```

## 8. Testing

### Test Environment Setup:
1. Use virtual devices for development
2. Implement mock hardware responses
3. Test all integration points

### Test Cases:
- Barcode scanning accuracy
- Receipt printing format
- Payment processing flow
- Error handling scenarios

## 9. Deployment Considerations

### Production Setup:
1. Dedicated network for POS hardware
2. Backup power supplies
3. Regular maintenance schedule
4. Staff training on hardware operation

### Monitoring:
- Hardware status monitoring
- Error logging and alerts
- Performance metrics
- Usage analytics

This integration guide provides a comprehensive approach to connecting web-based POS systems with physical hardware devices commonly used in retail environments. 