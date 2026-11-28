import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../locales';
import DownloadPage from '../DownloadPage';
import HardwareSection from '../HardwareSection';

describe('Landing & Download i18n (bn / en)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn');
  });

  afterAll(async () => {
    await i18n.changeLanguage('bn');
  });

  test('switches DownloadPage header, content, and footer between Bangla and English', async () => {
    render(
      <MemoryRouter>
        <DownloadPage initialOs="windows" />
      </MemoryRouter>
    );

    expect(screen.getByText('ডেস্কটপ পিওএস ও মোবাইল অ্যাপ ডাউনলোড করুন')).toBeInTheDocument();
    expect(screen.getByTestId('landing-lang-toggle')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('landing-lang-toggle'));

    expect(await screen.findByText('Download Desktop POS & Mobile App')).toBeInTheDocument();
    expect(screen.getByTestId('detected-os-badge')).toHaveTextContent('Detected OS: Windows');
    expect(screen.getByRole('link', { name: /Login/i })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('landing-lang-toggle'));
    expect(await screen.findByText('ডেস্কটপ পিওএস ও মোবাইল অ্যাপ ডাউনলোড করুন')).toBeInTheDocument();
  });

  test('translates HardwareSection packages and components when language is English', async () => {
    await i18n.changeLanguage('en');

    render(<HardwareSection />);

    expect(screen.getByText('POS Hardware')).toBeInTheDocument();
    expect(screen.getByText(/Tested hardware for your POS/i)).toBeInTheDocument();
    expect(screen.getByText('POS Peripheral Kit (Printer + Scanner + Cash Drawer)')).toBeInTheDocument();
    expect(screen.getByText('Rongta RP335 80mm Thermal POS Printer')).toBeInTheDocument();
  });
});
