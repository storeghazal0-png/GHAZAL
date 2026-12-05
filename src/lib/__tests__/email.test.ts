import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sendMock = vi.fn();

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: sendMock,
    };
  },
}));

import {
  resolvePublicAppUrl,
  buildAdminOrderUrl,
  sendNewOrderNotificationEmail,
} from '../email';

describe('Order notification email URL resolution', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('rejects localhost and 127.0.0.1 URLs and falls back to the production domain', () => {
    expect(
      resolvePublicAppUrl({
        PUBLIC_APP_URL: 'http://localhost:3000',
        NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3000',
      })
    ).toBe('https://www.ghazal-mackup.com');

    expect(
      resolvePublicAppUrl({
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000/',
      })
    ).toBe('https://www.ghazal-mackup.com');
  });

  it('uses a valid non-localhost public URL and trims trailing slashes', () => {
    expect(
      resolvePublicAppUrl({
        PUBLIC_APP_URL: 'https://www.ghazal-mackup.com/',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      })
    ).toBe('https://www.ghazal-mackup.com');
  });

  it('builds a direct order management URL when orderId is available', () => {
    expect(
      buildAdminOrderUrl('https://www.ghazal-mackup.com', 'ord-uuid-123', 'ORD-ABCD1234')
    ).toBe('https://www.ghazal-mackup.com/admin/orders/ord-uuid-123');
  });

  it('falls back to a filtered search URL when only order reference is available', () => {
    expect(
      buildAdminOrderUrl('https://www.ghazal-mackup.com', undefined, 'ORD-ABCD1234')
    ).toBe('https://www.ghazal-mackup.com/admin/orders?search=ORD-ABCD1234');
  });

  it('dispatches new order email with direct order management link even when env has localhost', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    process.env.PUBLIC_APP_URL = 'http://localhost:3000';
    sendMock.mockResolvedValue({ data: { id: 'email_123' }, error: null });

    const res = await sendNewOrderNotificationEmail({
      orderId: '9f8e7d6c-1234-5678-90ab-cdef12345678',
      reference: 'ORD-1234ABCD',
      customerName: 'سارة',
      customerPhone: '0790000000',
      items: [
        { name: 'Lipstick', quantity: 1, unitPrice: 5000, total: 5000 },
      ],
      subtotalFils: 5000,
      shippingCostFils: 2000,
      grandTotalFils: 7000,
    });

    expect(res.success).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const sentPayload = sendMock.mock.calls[0][0];
    const expectedUrl =
      'https://www.ghazal-mackup.com/admin/orders/9f8e7d6c-1234-5678-90ab-cdef12345678';
    expect(sentPayload.html).toContain(`href="${expectedUrl}"`);
    expect(sentPayload.text).toContain(expectedUrl);
    expect(sentPayload.html).not.toContain('localhost:3000');
    expect(sentPayload.text).not.toContain('localhost:3000');
  });
});
