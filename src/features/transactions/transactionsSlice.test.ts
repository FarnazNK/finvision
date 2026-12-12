import { makeStore } from '@/app/store';
import {
  selectFilteredTransactions,
  externalCashFlows,
  } from '@/features/transactions/transactionsSlice';
import type { Transaction } from '@/types/domain';

const sample: Transaction[] = [
  { id: 'a', date: '2026-04-01T00:00:00Z', type: 'buy', symbol: 'AAPL', description: 'Buy 5 AAPL', amount: -800, currency: 'USD', status: 'settled' },
  { id: 'b', date: '2026-04-02T00:00:00Z', type: 'dividend', symbol: 'BND', description: 'BND dividend', amount: 22, currency: 'USD', status: 'settled' },
  { id: 'c', date: '2026-04-03T00:00:00Z', type: 'fee', description: 'Advisory fee', amount: -12, currency: 'USD', status: 'settled' },
];

function withTx() {
  return makeStore({
    transactions: { items: sample, filter: 'all', search: '' },
  });
}

describe('transactions selectors', () => {
  test('returns all items when filter is "all" and search is empty', () => {
    const store = withTx();
    expect(selectFilteredTransactions(store.getState())).toHaveLength(3);
  });

  test('filters by transaction type', () => {
    const store = withTx();
    store.getState().filterChanged('dividend');
    const result = selectFilteredTransactions(store.getState());
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('b');
  });

  test('search matches symbol case-insensitively', () => {
    const store = withTx();
    store.getState().searchChanged('aapl');
    const result = selectFilteredTransactions(store.getState());
    expect(result.map((t) => t.id)).toEqual(['a']);
  });

  test('search matches description text', () => {
    const store = withTx();
    store.getState().searchChanged('advisory');
    const result = selectFilteredTransactions(store.getState());
    expect(result.map((t) => t.id)).toEqual(['c']);
  });

  test('filter and search compose with AND semantics', () => {
    const store = withTx();
    store.getState().filterChanged('buy');
    store.getState().searchChanged('aapl');
    expect(selectFilteredTransactions(store.getState()).map((t) => t.id)).toEqual(['a']);

    store.getState().searchChanged('bnd'); // no buy matches "bnd"
    expect(selectFilteredTransactions(store.getState())).toEqual([]);
  });
});

describe('transactionAdded action', () => {
  test('prepends the new transaction', () => {
    const store = withTx();
    const newTx: Transaction = {
      id: 'd', date: '2026-04-04T00:00:00Z', type: 'deposit',
      description: 'ACH deposit', amount: 500, currency: 'USD', status: 'pending',
    };
    store.getState().transactionAdded(newTx);
    expect(store.getState().transactions.items[0]).toEqual(newTx);
    expect(store.getState().transactions.items).toHaveLength(4);
  });
});


test('external cash flows exclude trades, dividends, fees and unsettled transfers', () => {
  const items: Transaction[] = [...sample,
    {...sample[0], id:'d', type:'deposit', amount:2500},
    {...sample[0], id:'w', type:'withdrawal', amount:-1500},
    {...sample[0], id:'p', type:'deposit', amount:999, status:'pending'},
    {...sample[0], id:'f', type:'withdrawal', amount:-999, status:'failed'},
  ];
  expect(externalCashFlows(items,'USD')).toEqual({deposits:2500,withdrawals:1500});
  expect(externalCashFlows([...items,{...items[3],currency:'CAD'}],'USD')).toBeNull();
});
