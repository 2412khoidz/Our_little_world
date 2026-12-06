import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import qrcode from 'qrcode-generator';
import { RemoteShareModal } from '../../src/features/couple/RemoteShareModal';

describe('RemoteShareModal single durable HTTPS share link', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hides temporary LAN URLs while tunnel is starting and shows only the single durable HTTPS URL once ready', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          active: true,
          tunnelStatus: 'starting',
          provider: null,
          shareUrl: null,
          publicShareUrl: null,
          lanShareUrl: null,
          tunnelError: null,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(<RemoteShareModal onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getByTestId('remote-share-starting-note')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('remote-share-url-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('remote-share-copy-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('remote-share-qr')).not.toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/192\.168\./);
    unmount();

    const readyUrl = 'https://durable-couple-link.trycloudflare.com/__share/token-123';
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          active: true,
          tunnelStatus: 'ready',
          provider: 'cloudflared',
          shareUrl: readyUrl,
          publicShareUrl: readyUrl,
          lanShareUrl: null,
          tunnelError: null,
        },
      }),
    });

    render(<RemoteShareModal onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('remote-share-url-input')).toHaveValue(readyUrl);
    });
    expect(document.body.textContent ?? '').not.toMatch(/Copy LAN|Cùng Wi-Fi:|192\.168\./);
    const qrFor = (url: string) => {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return qr.createDataURL(4);
    };
    expect(screen.getByTestId('remote-share-qr')).toHaveAttribute('src', qrFor(readyUrl));

    const rotatedUrl = readyUrl.replace('token-123', 'token-456');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true, data: {
      active: true, tunnelStatus: 'ready', publicShareUrl: rotatedUrl,
    } }) });
    fireEvent.click(screen.getByRole('button', { name: 'Đổi link mới' }));
    await waitFor(() => {
      expect(screen.getByTestId('remote-share-url-input')).toHaveValue(rotatedUrl);
      expect(screen.getByTestId('remote-share-qr')).toHaveAttribute('src', qrFor(rotatedUrl));
    });
  });

  it('removes the QR if an already shared tunnel disconnects', async () => {
    const publicShareUrl = 'https://active-link.trycloudflare.com/__share/pair';
    const lanShareUrl = 'http://192.168.1.42/__share/pair';
    const fetchMock = vi.fn().mockResolvedValueOnce({
      json: async () => ({ ok: true, data: { active: true, tunnelStatus: 'ready', publicShareUrl } }),
    }).mockResolvedValue({
      json: async () => ({
        ok: true,
        data: {
          active: true,
          tunnelStatus: 'error',
          lanShareUrl,
          publicShareUrl,
          tunnelError: 'Đường link HTTPS đã mất kết nối.',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<RemoteShareModal onClose={() => {}} />);
    expect(await screen.findByTestId('remote-share-qr')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('remote-share-qr')).not.toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByText('Đường link HTTPS đã mất kết nối.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Link Wi-Fi nội bộ' })).toHaveValue(lanShareUrl);
    expect(screen.getByRole('button', { name: 'Đổi link mới' })).toBeEnabled();
  });
});
