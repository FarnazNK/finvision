/ Solution to docs/kdb-fx-exercise.md. Try it yourself before reading this.
/ Run from the repository root: q market_lab/q/fx_solution.q
/ q evaluates right to left, and % means divide.

/ 1. Load: D = date, F = float, first row holds the column names
fx:("DFFF";enlist ",") 0: `:market_lab/data/fx.csv
show 5#fx

/ 2. Total change over the period
change:{-1+last[x]%first x}

/ 3. Biggest drop: maxs is the highest value seen so far
maxDrop:{max 1-x%maxs x}

/ 4. Annualized volatility: daily returns, sample deviation, 252 trading days
rets:{1_ -1+x%prev x}
annualVol:{sqrt[252]*sdev rets x}

/ 5. All currencies in one table, with the loss on 5,000 CAD
p:fx`usd`eur`gbp
show ([] ccy:`usd`eur`gbp; chg:change each p; drop1:maxDrop each p; vol:annualVol each p; loss:5000*maxDrop each p)

/ 6. When did the euro's drop start and end?
dropDates:{[d;x] dd:1-x%maxs x; t:dd?max dd; h:(t+1)#x; `peak`trough!(d h?max h;d t)}
show dropDates[fx`date;fx`eur]
