import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppThemeProvider } from '@/theme/AppThemeProvider';
import * as auth from '@/services/authClient';
import { AccountPage } from './AccountPage';

jest.mock('@/services/authClient', () => ({
  getAccessToken: jest.fn(() => 'token'),
  clearAccessToken: jest.fn(),
  fetchAccount: jest.fn(),
  fetchSavedHoldings: jest.fn(),
  saveHolding: jest.fn(),
  updateHolding: jest.fn(),
  deleteHolding: jest.fn(),
}));
const api = jest.mocked(auth);
const apple = {
  id: 2, symbol: 'AAPL', name: 'Apple', assetClass: 'equity' as const,
  quantity: 2, costBasis: 100, currency: 'USD',
};

beforeAll(() => {
  AbortSignal.timeout ??= () => new AbortController().signal;
});
beforeEach(() => {
  jest.clearAllMocks();
  api.fetchAccount.mockResolvedValue({ id: 1, email: 'demo@example.com' });
  api.fetchSavedHoldings.mockResolvedValue([apple]);
});

async function open() {
  render(<AppThemeProvider><MemoryRouter><AccountPage /></MemoryRouter></AppThemeProvider>);
  await screen.findByRole('cell', { name: 'AAPL' });
}

it('edits a holding in place and returns to the add form', async () => {
  api.updateHolding.mockResolvedValue({ ...apple, quantity: 3 });
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Edit AAPL' }));
  const quantity = screen.getByLabelText('Quantity');
  expect(quantity).toHaveValue(2);
  await userEvent.clear(quantity);
  await userEvent.type(quantity, '3');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('cell', { name: '3' })).toBeInTheDocument();
  expect(api.updateHolding).toHaveBeenCalledWith(
    2, expect.objectContaining({ symbol: 'AAPL', quantity: 3, costBasis: 100 }), expect.anything());
  expect(api.saveHolding).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Save holding' })).toBeInTheDocument();
});

it('deletes only after confirmation', async () => {
  api.deleteHolding.mockResolvedValue();
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Delete AAPL' }));
  expect(api.deleteHolding).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Confirm delete AAPL' }));
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'AAPL' })).not.toBeInTheDocument());
});

it('keeps the row and shows the error when deleting fails', async () => {
  api.deleteHolding.mockRejectedValue(new Error('Account request failed (500).'));
  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Delete AAPL' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm delete AAPL' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('500');
  expect(within(screen.getByRole('table')).getByText('AAPL')).toBeInTheDocument();
});
