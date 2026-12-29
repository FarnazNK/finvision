/ Recomputes the Currency risk page: volatility, largest drop and largest rise per currency.
/ Usage: q crosscheck.q boc_rates.csv        (columns: cur,date,rate)
system "P 0"
fx:`cur`date xasc ("SDF";enlist ",") 0: hsym `$first .z.x

/ biggest fall below the highest rate so far, and biggest climb above the lowest
maxDrop:{max 1-x%maxs x}
maxRise:{max -1+x%mins x}

/ daily returns, then their sample deviation scaled to 252 trading days
rets:{1_ -1+x%prev x}
annualVol:{sqrt[252]*sdev rets x}

-1 .j.j 0!select n:-1+count rate,vol:annualVol rate,drop:maxDrop rate,rise:maxRise rate by cur from fx;
exit 0
