import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VariationsPage from '../../pages/inventory/VariationsPage';
import { catalogApi } from '../../services/ErpApiService';

jest.mock('../../services/ErpApiService', () => ({
  catalogApi: {
    listVariationTemplates: jest.fn(),
    listProducts: jest.fn(),
    listVariants: jest.fn(),
  },
}));

beforeEach(() => {
  catalogApi.listVariationTemplates.mockResolvedValue([
    { template_uuid: 't-1', variation_name: 'Size', variation_name_bn: 'সাইজ', variation_type: 'size', default_values: ['S', 'M'] },
  ]);
  catalogApi.listProducts.mockResolvedValue([{ product_uuid: 'p-1', name: 'শার্ট' }]);
  catalogApi.listVariants.mockResolvedValue([]);
});

it('opens on product variants and can switch to templates', async () => {
  render(<VariationsPage />);
  expect(await screen.findByText(/choose a product/i)).toBeInTheDocument();
  expect(catalogApi.listProducts).toHaveBeenCalled();

  await userEvent.click(screen.getByRole('tab', { name: /templates/i }));
  expect(await screen.findByText('সাইজ')).toBeInTheDocument();
});
