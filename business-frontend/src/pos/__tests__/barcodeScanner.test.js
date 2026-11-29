import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BarcodeScannerDialog from '../BarcodeScannerDialog';

const mockStart = jest.fn();
const mockStop = jest.fn();
const mockClear = jest.fn();
const mockGetCameras = jest.fn();

jest.mock('html5-qrcode', () => {
  class Html5Qrcode {
    constructor() {
      this.isScanning = true;
    }

    start(...args) {
      return mockStart(...args);
    }

    stop(...args) {
      return mockStop(...args);
    }

    clear(...args) {
      return mockClear(...args);
    }

    static getCameras(...args) {
      return mockGetCameras(...args);
    }
  }
  return {
    Html5Qrcode,
    Html5QrcodeSupportedFormats: {
      QR_CODE: 0,
      EAN_13: 9,
      EAN_8: 10,
      CODE_128: 5,
      CODE_39: 3,
      UPC_A: 14,
      UPC_E: 15,
      ITF: 8,
      CODABAR: 2,
    },
  };
});

describe('BarcodeScannerDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCameras.mockResolvedValue([{ id: 'cam-1', label: 'Back Camera' }]);
    mockStart.mockResolvedValue(undefined);
    mockStop.mockResolvedValue(undefined);
    mockClear.mockReturnValue(undefined);
  });

  it('starts camera scanner when opened and calls onScan + onClose when a code is decoded', async () => {
    const onScan = jest.fn();
    const onClose = jest.fn();

    let capturedSuccess;
    mockStart.mockImplementation((_cam, _config, onSuccess) => {
      capturedSuccess = onSuccess;
      return Promise.resolve();
    });

    render(<BarcodeScannerDialog open onClose={onClose} onScan={onScan} />);

    expect(screen.getByText('বারকোড / QR কোড স্ক্যানার')).toBeInTheDocument();
    await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(1));

    // Simulate camera decoding a barcode or QR code
    capturedSuccess('8901234567890');

    expect(onScan).toHaveBeenCalledWith('8901234567890');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a readable Bangla error when camera access fails and allows manual code entry', async () => {
    mockGetCameras.mockRejectedValue(new Error('Permission denied'));
    const onScan = jest.fn();
    const onClose = jest.fn();

    render(<BarcodeScannerDialog open onClose={onClose} onScan={onScan} />);

    expect(await screen.findByText(/ক্যামেরা চালু করা যায়নি/)).toBeInTheDocument();

    const input = screen.getByLabelText('বারকোড বা QR কোড লিখুন');
    await userEvent.type(input, 'QR-SKU-101');
    await userEvent.click(screen.getByRole('button', { name: 'যোগ করুন' }));

    expect(onScan).toHaveBeenCalledWith('QR-SKU-101');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
