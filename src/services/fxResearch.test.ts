import { fxWindow, alignFx } from './fxResearch';
const rows=[{date:'2025-01-01',value:1},{date:'2025-02-01',value:2},{date:'2025-02-03',value:3}];
it('uses trailing calendar dates ending at the latest observation',()=>{
  expect(fxWindow(rows,30)).toEqual(rows.slice(1));
  expect(fxWindow(rows,90)).toEqual(rows);
  expect(fxWindow([],30)).toEqual([]);
});
it('aligns only common observation dates and indexes to the same start',()=>{
  expect(alignFx(rows,[{date:'2025-01-02',value:10},{date:'2025-02-01',value:20},{date:'2025-02-03',value:25}])).toEqual([
    {date:'2025-02-01',value:2,otherValue:20,primary:100,comparison:100},
    {date:'2025-02-03',value:3,otherValue:25,primary:150,comparison:125},
  ]);
  expect(alignFx(rows,[])).toEqual([]);
});
