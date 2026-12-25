import { renderWithProviders, screen, within } from '@/test/utils';
import { KdbCheckCard } from './KdbCheckCard';

it('shows both results side by side and says the q run is saved', () => {
  renderWithProviders(<KdbCheckCard />);
  const euro = within(screen.getByRole('row', { name: /Euro biggest drop/i }));
  expect(euro.getAllByText('5.8419%')).toHaveLength(2);
  expect(screen.getAllByText('Yes')).toHaveLength(6);
  expect(screen.queryByText('No')).not.toBeInTheDocument();
  expect(screen.getByText(/This is a\s+saved result/)).toBeInTheDocument();
});
