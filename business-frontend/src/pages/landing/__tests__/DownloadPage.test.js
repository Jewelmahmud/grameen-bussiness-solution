import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DownloadPage from '../DownloadPage';
import { detectDesktopOS, DESKTOP_POS_OPTIONS, MOBILE_APP_STORES } from '../downloadData';

const renderPage = (props = {}) =>
  render(
    <MemoryRouter>
      <DownloadPage {...props} />
    </MemoryRouter>
  );

describe('detectDesktopOS', () => {
  test('detects Windows from navigator platform or userAgent', () => {
    expect(detectDesktopOS({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe('windows');
    expect(detectDesktopOS({ userAgentData: { platform: 'Windows' }, platform: '', userAgent: '' })).toBe('windows');
  });

  test('detects macOS from navigator platform or userAgent', () => {
    expect(detectDesktopOS({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })).toBe('macos');
    expect(detectDesktopOS({ userAgentData: { platform: 'macOS' }, platform: '', userAgent: '' })).toBe('macos');
  });

  test('detects Linux from navigator platform or userAgent', () => {
    expect(detectDesktopOS({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' })).toBe('linux');
    expect(detectDesktopOS({ userAgentData: { platform: 'Linux' }, platform: '', userAgent: '' })).toBe('linux');
  });

  test('falls back to windows for unknown or missing navigator', () => {
    expect(detectDesktopOS(undefined)).toBe('windows');
    expect(detectDesktopOS({ platform: '', userAgent: 'CustomBrowser/1.0' })).toBe('windows');
  });
});

describe('DownloadPage', () => {
  test('sets Windows as the default desktop POS download when OS is windows', () => {
    renderPage({ initialOs: 'windows' });

    const primaryBtn = screen.getByTestId('primary-pos-download');
    expect(primaryBtn).toHaveTextContent(DESKTOP_POS_OPTIONS.windows.ctaLabel);
    expect(primaryBtn).toHaveAttribute('href', DESKTOP_POS_OPTIONS.windows.downloadUrl);
    expect(screen.getByTestId('detected-os-badge')).toHaveTextContent('Windows');
  });

  test('sets macOS as the default desktop POS download when OS is macos', () => {
    renderPage({ initialOs: 'macos' });

    const primaryBtn = screen.getByTestId('primary-pos-download');
    expect(primaryBtn).toHaveTextContent(DESKTOP_POS_OPTIONS.macos.ctaLabel);
    expect(primaryBtn).toHaveAttribute('href', DESKTOP_POS_OPTIONS.macos.downloadUrl);
    expect(screen.getByTestId('detected-os-badge')).toHaveTextContent('macOS');
  });

  test('sets Linux as the default desktop POS download when OS is linux', () => {
    renderPage({ initialOs: 'linux' });

    const primaryBtn = screen.getByTestId('primary-pos-download');
    expect(primaryBtn).toHaveTextContent(DESKTOP_POS_OPTIONS.linux.ctaLabel);
    expect(primaryBtn).toHaveAttribute('href', DESKTOP_POS_OPTIONS.linux.downloadUrl);
    expect(screen.getByTestId('detected-os-badge')).toHaveTextContent('Linux');
  });

  test('allows switching between Windows, macOS, and Linux options', () => {
    renderPage({ initialOs: 'windows' });

    fireEvent.click(screen.getByRole('button', { name: /macOS/i }));
    expect(screen.getByTestId('primary-pos-download')).toHaveTextContent(DESKTOP_POS_OPTIONS.macos.ctaLabel);

    fireEvent.click(screen.getByRole('button', { name: /Linux/i }));
    expect(screen.getByTestId('primary-pos-download')).toHaveTextContent(DESKTOP_POS_OPTIONS.linux.ctaLabel);
  });

  test('renders Google Play Store and Apple App Store links for Grameen Business Solution App', () => {
    renderPage({ initialOs: 'windows' });

    const playLink = screen.getByTestId('play-store-link');
    const appleLink = screen.getByTestId('app-store-link');

    expect(playLink).toHaveAttribute('href', MOBILE_APP_STORES.googlePlay.url);
    expect(appleLink).toHaveAttribute('href', MOBILE_APP_STORES.appleAppStore.url);
    expect(screen.getByRole('heading', { name: /Grameen Business Solution App/i })).toBeInTheDocument();
  });
});
