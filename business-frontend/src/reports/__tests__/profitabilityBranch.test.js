import React from 'react';
import { render, screen } from '@testing-library/react';
import ProfitabilityBranchTab from '../ProfitabilityBranchTab';
import { buildPrintableReportHtml } from '../../utils/printReport';
import { reportApi } from '../../services/ErpApiService';

describe('ProfitabilityBranchTab & printReport', () => {
  test('default reportApi exports profitability, branch report, and globalSearch', () => {
    expect(typeof reportApi.getProfitabilityReport).toBe('function');
    expect(typeof reportApi.getBranchReport).toBe('function');
    expect(typeof reportApi.globalSearch).toBe('function');
  });

  test('buildPrintableReportHtml escapes HTML and renders table', () => {
    const html = buildPrintableReportHtml({
      title: 'Test <Report>',
      headers: ['A', 'B'],
      rows: [['x', '100']],
    });
    expect(html).toContain('Test &lt;Report&gt;');
    expect(html).toContain('<td>100</td>');
  });

  test('renders product profitability and branch rows', async () => {
    const api = {
      getProfitabilityReport: jest.fn().mockResolvedValue({
        summary: { revenue: 5000, cogs: 3000, gross_profit: 2000, margin_pct: 40 },
        by_product: [{ product_uuid: 'p1', product_name: 'Phone X1', category_name: 'Mobile', qty_sold: 2, revenue: 5000, cogs: 3000, gross_profit: 2000, margin_pct: 40 }],
      }),
      getBranchReport: jest.fn().mockResolvedValue({
        branches: [{ branch_uuid: 'b1', branch_name: 'প্রধান শাখা', branch_code: 'MAIN', order_count: 5, sales_total: 5000, collected_total: 4500 }],
      }),
    };
    render(<ProfitabilityBranchTab api={api} />);
    expect(await screen.findByText('Phone X1')).toBeInTheDocument();
    expect(screen.getByText('প্রধান শাখা')).toBeInTheDocument();
  });
});
