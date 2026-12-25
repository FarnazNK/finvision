/ Biggest drop and yearly volatility for USD, EUR and GBP against CAD.
/ Prints one line of JSON. Run it through: python3 -m market_lab.kdb_report
system "P 12"
fx:("DFFF";enlist ",") 0: `:market_lab/data/fx.csv

/ biggest fall below the highest price seen so far
maxDrop:{max 1-x%maxs x}

/ daily returns, then their sample deviation scaled to 252 trading days
rets:{1_ -1+x%prev x}
annualVol:{sqrt[252]*sdev rets x}

c:`usd`eur`gbp
p:fx c
-1 .j.j `rows`start`end`version`maxDrop`annualVol!(count fx;first fx`date;last fx`date;.z.K;c!maxDrop each p;c!annualVol each p);
exit 0
