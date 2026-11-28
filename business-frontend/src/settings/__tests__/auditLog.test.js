import React from 'react';
import { render, screen } from '@testing-library/react';
import AuditLogTab from '../AuditLogTab';

describe('AuditLogTab', () => {
  it('renders audit entries with action labels and filter', async () => {
    const api = {
      list: jest.fn().mockResolvedValue([
        {
          audit_uuid: 'a-1',
          log_date: '2026-11-26',
          action: 'pos_discount_override',
          entity_type: 'pos_sale',
          actor_name: 'করিম (ক্যাশিয়ার)',
          details: { discount_pct: 12, reason: 'নিয়মিত ক্রেতা' },
        },
      ]),
    };
    render(<AuditLogTab api={api} />);
    expect(await screen.findByText('পিওএস ছাড় অনুমোদন')).toBeInTheDocument();
    expect(screen.getByText(/নিয়মিত ক্রেতা/)).toBeInTheDocument();
  });
});
