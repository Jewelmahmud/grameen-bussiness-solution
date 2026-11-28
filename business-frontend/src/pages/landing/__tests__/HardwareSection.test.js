import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import HardwareSection from '../HardwareSection';
import {
  HARDWARE_BUNDLES,
  HARDWARE_COMPONENTS,
  buildHardwareWhatsAppUrl,
} from '../hardwareData';

describe('hardwareData', () => {
  test('builds a pre-filled WhatsApp order URL with product, quantity, and total', () => {
    const item = HARDWARE_COMPONENTS[0];
    const url = buildHardwareWhatsAppUrl({
      item,
      quantity: 2,
      customerName: 'রহিম উদ্দিন',
      shopName: 'রহিম স্টোর',
      phone: '01711000000',
      address: 'মিরপুর, ঢাকা',
    });

    expect(url).toContain('https://wa.me/');
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain(item.name);
    expect(decoded).toContain('2');
    expect(decoded).toContain('রহিম উদ্দিন');
    expect(decoded).toContain('01711000000');
  });
});

describe('HardwareSection', () => {
  test('renders both hardware packages and all three single components', () => {
    render(<HardwareSection />);

    HARDWARE_BUNDLES.forEach((b) => {
      expect(screen.getByText(b.name)).toBeInTheDocument();
      expect(screen.getByAltText(b.name)).toHaveAttribute('src', b.image);
    });
    HARDWARE_COMPONENTS.forEach((c) => {
      expect(screen.getByText(c.name)).toBeInTheDocument();
      expect(screen.getByAltText(c.name)).toHaveAttribute('src', c.image);
    });
  });

  test('opens order dialog with selected item, updates total on quantity change, and submits request', () => {
    render(<HardwareSection />);

    fireEvent.click(screen.getByTestId('order-btn-thermal-printer'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('order-dialog-total')).toHaveTextContent('৳৫,৫০০');

    const qtyInput = screen.getByLabelText(/পরিমাণ/i);
    fireEvent.change(qtyInput, { target: { value: '2' } });
    expect(screen.getByTestId('order-dialog-total')).toHaveTextContent('৳১১,০০০');

    fireEvent.change(screen.getByLabelText(/আপনার নাম/i), { target: { value: 'করিম' } });
    fireEvent.change(screen.getByLabelText(/মোবাইল নম্বর/i), { target: { value: '01811000000' } });
    fireEvent.click(screen.getByRole('button', { name: /অর্ডার রিকোয়েস্ট জমা দিন/i }));

    expect(screen.getByTestId('hardware-order-success')).toBeInTheDocument();
  });
});
