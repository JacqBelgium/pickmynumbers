// js/generator.js
// PickMyNumbers — EuroMillions Number Optimizer

// =====================
// GEWOGEN SCORING
// =====================
function getWeight(machine, bal) {
  const mbDraws = ALL_DRAWS.filter(d => d.machine === machine && d.bal === bal).length;
  if (mbDraws > 80) return 10;
  if (mbDraws > 60) return 8;
  if (mbDraws > 40) return 6;
  if (mbDraws > 20) return 4;
  if (mbDraws >= 10) return 2;
  return 1;
}

function getWeightedDraws(machine, bal) {
  const weight = getWeight(machine, bal);
  const mbDraws = ALL_DRAWS.filter(d => d.machine === machine && d.bal === bal).length;
  const useAllYears = mbDraws >= 100;
  const cutoffDraw = 1804;

  const weighted = [];
  ALL_DRAWS.forEach(d => {
    if (d.machine === machine && d.bal === bal) {
      for (let i = 0; i < weight; i++) weighted.push(d);
    } else if (d.machine === 0 || d.machine !== machine || d.bal !== bal) {
      if (useAllYears || (d.draw && d.draw >= cutoffDraw)) {
        weighted.push(d);
      }
    }
  });
  return weighted;
}

// Modus A: alleen echte M/B draws, geen weging
function getStrictDraws(machine, bal) {
  return ALL_DRAWS.filter(d => d.machine === machine && d.bal === bal);
}

function getAvailableMachineBal() {
  const combos = {};
  ALL_DRAWS.forEach(d => {
    if (d.machine > 0) {
      const key = `M${d.machine}/B${d.bal}`;
      combos[key] = (combos[key] || 0) + 1;
    }
  });
  return combos;
}


// =====================
// FREQ DATA
// =====================
function getFreqData(field) {
  const maxN=field==='stars'?12:50;
  const freq=new Array(maxN+1).fill(0),lastSeen=new Array(maxN+1).fill(undefined);
  const draws = getWeightedDraws(currentMachine, currentBal);
  draws.forEach((d,i)=>{d[field].forEach(n=>{freq[n]++;if(lastSeen[n]===undefined)lastSeen[n]=i;});});
  return{freq,lastSeen,maxN,total:draws.length};
}

function getFreqDataFromDraws(field, draws) {
  const maxN = field === 'stars' ? 12 : 50;
  const freq = new Array(maxN + 1).fill(0);
  const lastSeen = new Array(maxN + 1).fill(undefined);
  draws.forEach((d, i) => {
    d[field].forEach(n => {
      freq[n]++;
      if (lastSeen[n] === undefined) lastSeen[n] = i;
    });
  });
  return { freq, lastSeen, maxN, total: draws.length };
}

function getTier(f){
  const T=getWeightedDraws(currentMachine, currentBal).length;
  const avg=(T*5)/50;
  const lo=Math.round(avg*0.67), hi=Math.round(avg*1.33);
  return f>hi?'hot':f>=lo?'avg':'cold';
}

function buildPool(field,tier){
  const{freq,lastSeen,maxN,total}=getFreqData(field);
  const pool=[];
  for(let n=1;n<=maxN;n++){
    const f=freq[n]||0,t=field==='stars'?'star':getTier(f);
    if(t!==tier) continue;
    const absent=lastSeen[n]!==undefined?lastSeen[n]:total;
    pool.push({num:n,score:f>0?Math.max(0.01,absent/(total/f)):0.01,freq:f});
  }
  return pool;
}

function buildPoolFromDraws(field, draws) {
  const { freq, lastSeen, maxN, total } = getFreqDataFromDraws(field, draws);
  const avg = (total * 5) / 50;
  const lo = Math.round(avg * 0.67);
  const hi = Math.round(avg * 1.33);
  const pool = [];
  for (let n = 1; n <= maxN; n++) {
    const f = freq[n] || 0;
    const absent = lastSeen[n] !== undefined ? lastSeen[n] : total;
    const score = f > 0 ? Math.max(0.01, absent / (total / f)) : 0.01;
    const tier = f > hi ? 'hot' : f >= lo ? 'avg' : 'cold';
    if (tier === 'hot' || tier === 'avg') {
      pool.push({ num: n, score, freq: f });
    }
  }
  return pool;
}

function getPickDist(){
  const hp=buildPool('nums','hot'),ap=buildPool('nums','avg');
  const active=hp.length+ap.length;
  return hp.length/active>0.5?{hot:3,avg:2,label:'3h+2a'}:{hot:2,avg:3,label:'2h+3a'};
}

function getPickDistFromDraws(draws) {
  const pool = buildPoolFromDraws('nums', draws);
  const { freq, total } = getFreqDataFromDraws('nums', draws);
  const avg = (total * 5) / 50;
  const hi = Math.round(avg * 1.33);
  const hot = pool.filter(p => freq[p.num] > hi).length;
  const av = pool.filter(p => freq[p.num] <= hi).length;
  const active = hot + av;
  return active > 0 && hot / active > 0.5 ? { hot: 3, avg: 2 } : { hot: 2, avg: 3 };
}

// Ster-indeling (instelbaar in admin):
//   'threshold' = Standaard: hot/cold op basis van ±30% t.o.v. het gemiddelde
//   'rank'      = Gespreid:  top 3 hot / onderste 3 cold / rest avg
let STAR_TIER_MODE = 'rank';
try { const m = localStorage.getItem('em_star_mode'); if (m === 'rank' || m === 'threshold') STAR_TIER_MODE = m; } catch(e) {}
const STAR_TIER_COUNT = 3;

function getStarStrategy(){
  const mbDraws = ALL_DRAWS.filter(d => d.machine === currentMachine && d.bal === currentBal);
  const weighted = mbDraws.length >= 10 ? mbDraws : getWeightedDraws(currentMachine, currentBal);

  const starFreq = {};
  const starLastSeen = {};
  for(let n=1;n<=12;n++) starFreq[n]=0;

  weighted.forEach((d,i) => {
    d.stars.forEach(s => {
      starFreq[s]++;
      if(starLastSeen[s]===undefined) starLastSeen[s]=i;
    });
  });

  const total = weighted.length;
  const avgFreq = (total * 2) / 12;
  const hotThresh = avgFreq * 1.3;
  const coldThresh = avgFreq * 0.7;

  const starData = [];
  for(let n=1;n<=12;n++){
    const f = starFreq[n] || 0;
    const lastSeen = starLastSeen[n] !== undefined ? starLastSeen[n] : total;
    const expectedInterval = total / Math.max(f, 1);
    const freqScore = f / avgFreq;
    const overdueScore = lastSeen / expectedInterval;
    const combinedScore = (freqScore * 0.5) + (overdueScore * 0.5);
    const tier = f >= hotThresh ? 'hot' : f <= coldThresh ? 'cold' : 'avg';
    starData.push({n, f, freqScore, overdueScore, combinedScore, tier, lastSeen});
  }

  // Rangordelijke indeling: top N = hot, onderste N = cold, rest = avg.
  if (STAR_TIER_MODE === 'rank') {
    const byFreq = [...starData].sort((a,b) => b.f - a.f || b.combinedScore - a.combinedScore);
    byFreq.forEach((s, i) => {
      s.tier = i < STAR_TIER_COUNT ? 'hot' : i >= byFreq.length - STAR_TIER_COUNT ? 'cold' : 'avg';
    });
  }

  starData.sort((a,b) => b.combinedScore - a.combinedScore);

  const hotStars = starData.filter(s => s.tier === 'hot').map(s => s.n);
  const avgStars = starData.filter(s => s.tier === 'avg').map(s => s.n);
  const coldStars = starData.filter(s => s.tier === 'cold').map(s => s.n);

  const top5 = [...hotStars, ...avgStars].slice(0, 5);
  const top3 = top5.slice(0, 3);

  const combis2 = [];
  const sortedAvg = [...avgStars];

  if (hotStars.length >= 3) {
    for (let round = 0; combis2.length < 10; round++) {
      for (let h = 0; h < hotStars.length && combis2.length < 10; h++) {
        const avgIdx = (round * hotStars.length + h) % sortedAvg.length;
        if (sortedAvg.length > 0) {
          combis2.push([hotStars[h], sortedAvg[avgIdx]].sort((a,b)=>a-b));
        }
      }
      if (sortedAvg.length === 0) break;
    }
  } else if (hotStars.length === 2) {
    combis2.push([hotStars[0], hotStars[1]].sort((a,b)=>a-b));
    for (let i = 0; i < sortedAvg.length && combis2.length < 10; i++) {
      combis2.push([hotStars[i % 2], sortedAvg[i]].sort((a,b)=>a-b));
    }
  } else if (hotStars.length === 1) {
    for (let i = 0; i < sortedAvg.length && combis2.length < 6; i++) {
      combis2.push([hotStars[0], sortedAvg[i]].sort((a,b)=>a-b));
    }
    if (sortedAvg.length >= 2) {
      for (let i = 0; i < sortedAvg.length && combis2.length < 10; i++) {
        for (let j = i+1; j < sortedAvg.length && combis2.length < 10; j++) {
          const c = [sortedAvg[i], sortedAvg[j]].sort((a,b)=>a-b);
          if (!combis2.some(x => x[0]===c[0] && x[1]===c[1])) combis2.push(c);
        }
      }
    }
  }

  if (combis2.length < 3) {
    const allCandidates = [...hotStars, ...avgStars];
    for(let i=0; i<allCandidates.length && combis2.length<3; i++){
      for(let j=i+1; j<allCandidates.length && combis2.length<3; j++){
        const c = [allCandidates[i], allCandidates[j]].sort((a,b)=>a-b);
        if(!combis2.some(x => x[0]===c[0] && x[1]===c[1])) combis2.push(c);
      }
    }
  }

  const combis3 = [];
  for(let i=0;i<top5.length;i++)
    for(let j=i+1;j<top5.length;j++)
      for(let k=j+1;k<top5.length;k++){
        const combo = [top5[i],top5[j],top5[k]];
        if(combo.some(s => hotStars.includes(s)))
          combis3.push(combo.sort((a,b)=>a-b));
      }

  const top6 = [...hotStars, ...avgStars].slice(0, 6);
  const combis4 = [];
  for(let i=0;i<top6.length;i++)
    for(let j=i+1;j<top6.length;j++)
      for(let k=j+1;k<top6.length;k++)
        for(let l=k+1;l<top6.length;l++){
          const combo = [top6[i],top6[j],top6[k],top6[l]];
          if(combo.some(s => hotStars.includes(s)))
            combis4.push(combo.sort((a,b)=>a-b));
        }

  return {top3, top5, top6, hotStars, avgStars, coldStars, starData, combis:combis2, combis3, combis4, avgFreq, hotThresh, coldThresh};
}

function weightedPick(pool,count){
  const av=[...pool],pk=[];
  for(let i=0;i<count;i++){
    if(!av.length) break;
    const tot=av.reduce((s,x)=>s+x.score,0);
    let r=Math.random()*tot,idx=av.length-1;
    for(let j=0;j<av.length;j++){r-=av[j].score;if(r<=0){idx=j;break;}}
    pk.push(av[idx]);av.splice(idx,1);
  }
  return pk;
}


// =====================
// MONTE CARLO CONSENSUS
// =====================

// Genereer N tickets op basis van een pool, tel nummerfrequentie over alle runs
function monteCarloRuns(draws, runs) {
  const pool = buildPoolFromDraws('nums', draws);
  if (pool.length < 5) return null;

  const dist = getPickDistFromDraws(draws);
  const { freq: freqData, total } = getFreqDataFromDraws('nums', draws);
  const avg = (total * 5) / 50;
  const hi = Math.round(avg * 1.33);

  const hotPool = pool.filter(p => freqData[p.num] > hi);
  const avgPool = pool.filter(p => freqData[p.num] <= hi);

  const numCount = {};
  for (let n = 1; n <= 50; n++) numCount[n] = 0;

  for (let r = 0; r < runs; r++) {
    let hp = hotPool.length >= dist.hot ? hotPool : pool;
    let ap = avgPool.length >= dist.avg ? avgPool : pool;
    let hc = Math.min(dist.hot, hp.length);
    let ac = Math.min(dist.avg, ap.length);

    // Aanvullen als pools te klein
    if (hc + ac < 5) {
      hp = pool;
      ap = pool;
      hc = 2;
      ac = 3;
    }

    const picked = weightedPick(hp, hc);
    const pickedNums = picked.map(x => x.num);
    // Vul aan tot 5 vanuit avgPool zonder overlap
    const remaining = ap.filter(p => !pickedNums.includes(p.num));
    const extra = weightedPick(remaining.length >= ac ? remaining : pool.filter(p => !pickedNums.includes(p.num)), ac);
    const allNums = [...pickedNums, ...extra.map(x => x.num)];
    const unique = [...new Set(allNums)].slice(0, 5);
    unique.forEach(n => numCount[n]++);
  }

  // Rangschik op consensusfrequentie
  const ranked = Object.entries(numCount)
    .filter(([,c]) => c > 0)
    .map(([n, c]) => ({ num: parseInt(n), count: c, poolScore: pool.find(p => p.num === parseInt(n))?.score || 0 }))
    .sort((a, b) => b.count - a.count || b.poolScore - a.poolScore);

  return { ranked, numCount, pool };
}

// Bouw optimaal ticket uit consensus ranking met filter-check
function buildConsensusTicket(ranked, excludeNums = [], label = '') {
  const params = getDynamicParams(currentMachine, currentBal);
  const candidates = ranked.filter(r => !excludeNums.includes(r.num));

  // Probeer combinaties: pak top kandidaten en valideer filters
  for (let attempt = 0; attempt < 100; attempt++) {
    // Shuffle licht op basis van attempt (top blijft zwaar gewogen)
    const shuffled = attempt === 0
      ? candidates.slice(0, 15)
      : candidates.slice(0, Math.min(15 + attempt, candidates.length));

    // Greedy selectie: voeg één voor één toe, check filters na elke stap
    for (let startIdx = 0; startIdx <= Math.min(attempt, shuffled.length - 5); startIdx++) {
      const selected = [];
      const pool = [...shuffled];

      // Altijd de beste kandidaat als start (tenzij we variëren)
      if (attempt > 0 && startIdx < pool.length) {
        // Wissel de startkandidaat voor variatie
        const temp = pool[0];
        pool[0] = pool[startIdx];
        pool[startIdx] = temp;
      }

      for (const candidate of pool) {
        if (selected.length >= 5) break;
        selected.push(candidate.num);

        // Check consecutive na elke toevoeging
        if (selected.length >= 3) {
          const sorted = [...selected].sort((a, b) => a - b);
          let run = 1;
          for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] === sorted[i-1] + 1) run++;
            else run = 1;
            if (run >= 3) { selected.pop(); break; }
          }
          if (selected.length < pool.indexOf(candidate) + 1) continue;
        }
      }

      if (selected.length === 5) {
        const sorted = selected.sort((a, b) => a - b);
        const som = sorted.reduce((a, b) => a + b, 0);
        const odd = sorted.filter(n => n % 2 !== 0).length;
        const low = sorted.filter(n => n <= 25).length;

        // Check som en 2D matrix
        if (som >= params.somMin && som <= params.somMax && selectedMatrix.has(odd + '_' + low)) {
          return { nums: sorted, label };
        }
      }
    }
  }

  // Fallback: gewoon top 5
  const fallback = candidates.slice(0, 5).map(r => r.num).sort((a, b) => a - b);
  return { nums: fallback, label, fallback: true };
}

// Wheel ticket: pakt nummers die minst gebruikt zijn in vorige tickets
function buildWheelTicket(ranked, usedTickets) {
  const usedNums = usedTickets.flat();
  const usageCount = {};
  usedNums.forEach(n => usageCount[n] = (usageCount[n] || 0) + 1);

  const wheelCandidates = ranked
    .map(r => ({ ...r, usage: usageCount[r.num] || 0 }))
    .sort((a, b) => a.usage - b.usage || b.count - a.count);

  return buildConsensusTicket(wheelCandidates, [], 'Wheel');
}

// Zorg dat ticket max N overlap heeft met lijst van vorige tickets
function enforceMaxOverlap(ticket, prevNums, maxAllowed, ranked, label) {
  let result = ticket;
  let attempts = 0;
  while (attempts < 50) {
    const overlap = result.nums.filter(n => prevNums.includes(n)).length;
    if (overlap <= maxAllowed) return result;
    // Bouw opnieuw met exclude van te veel gebruikte nummers
    const overused = result.nums.filter(n => prevNums.includes(n));
    result = buildConsensusTicket(ranked, overused, label);
    attempts++;
  }
  return result;
}

// Sterren diversificatie: zorg voor minstens minUnique unieke sterren over alle tickets
function diversifyStars(starCombis, count, minUnique) {
  const result = [];
  const usedStars = {};
  for (let i = 0; i < count; i++) {
    // Zoek combi met laagste overlap met al gebruikte sterren
    let bestCombi = starCombis[i % starCombis.length] || [1, 2];
    let bestScore = 999;
    for (const combi of starCombis) {
      const score = combi.reduce((s, star) => s + (usedStars[star] || 0), 0);
      if (score < bestScore) {
        bestScore = score;
        bestCombi = combi;
      }
    }
    result.push(bestCombi);
    bestCombi.forEach(s => usedStars[s] = (usedStars[s] || 0) + 1);
  }
  return result;
}

// Hoofd consensus generatie: 6 tickets
function generateConsensusTickets() {
  const RUNS = 15;

  // Modus A: strict — alleen echte M/B draws
  const strictDraws = getStrictDraws(currentMachine, currentBal);
  // Modus B: weighted — M/B gewogen + context
  const weightedDraws = getWeightedDraws(currentMachine, currentBal);
  // Modus D: historisch breed — alle draws 2025+
  const cutoffDraw = 1804;
  const broadDraws = ALL_DRAWS.filter(d => d.draw && d.draw >= cutoffDraw);

  const mcA = monteCarloRuns(strictDraws.length >= 10 ? strictDraws : weightedDraws, RUNS);
  const mcB = monteCarloRuns(weightedDraws, RUNS);
  const mcD = monteCarloRuns(broadDraws.length >= 20 ? broadDraws : weightedDraws, RUNS);

  if (!mcA || !mcB) return null;

  // Gecombineerde ranking voor wheel tickets
  const combinedCount = {};
  mcA.ranked.forEach(r => combinedCount[r.num] = (combinedCount[r.num] || 0) + r.count);
  mcB.ranked.forEach(r => combinedCount[r.num] = (combinedCount[r.num] || 0) + r.count);
  if (mcD) mcD.ranked.forEach(r => combinedCount[r.num] = (combinedCount[r.num] || 0) + r.count);
  const combinedRanked = Object.entries(combinedCount)
    .map(([n, c]) => ({ num: parseInt(n), count: c }))
    .sort((a, b) => b.count - a.count);

  // Tweede laag ranking: rank 6-15 van mcA (voor T3)
  const secondLayerRanked = [...mcA.ranked].slice(5); // start na top-5

  // T1: Strict top consensus
  const t1 = buildConsensusTicket(mcA.ranked, [], 'Strict M/B');

  // T2: Weighted — max 1 overlap met T1
  let t2 = buildConsensusTicket(mcB.ranked, [], 'Weighted');
  t2 = enforceMaxOverlap(t2, t1.nums, 1, mcB.ranked, 'Weighted');

  // T3: Tweede laag strict (rank 6-15) — max 2 overlap met T1 en T2
  let t3 = buildConsensusTicket(secondLayerRanked.length >= 5 ? secondLayerRanked : mcA.ranked, [], 'Strict 2e laag');
  t3 = enforceMaxOverlap(t3, [...t1.nums, ...t2.nums], 2, secondLayerRanked.length >= 5 ? secondLayerRanked : mcA.ranked, 'Strict 2e laag');

  // T4: Historisch breed (wildcard) — max 2 overlap met T1+T2+T3
  let t4 = buildConsensusTicket(mcD ? mcD.ranked : combinedRanked, [], 'Historisch');
  t4 = enforceMaxOverlap(t4, [...t1.nums, ...t2.nums, ...t3.nums], 2, mcD ? mcD.ranked : combinedRanked, 'Historisch');

  // T5: Wheel op T1+T2+T3+T4
  const t5 = buildWheelTicket(combinedRanked, [t1.nums, t2.nums, t3.nums, t4.nums]);

  // T6: Wheel op T1+T2+T3+T4+T5
  const t6 = buildWheelTicket(combinedRanked, [t1.nums, t2.nums, t3.nums, t4.nums, t5.nums]);

  return { t1, t2, t3, t4, t5, t6, mcA, mcB, mcD };
}


// =====================
// FILTERS
// =====================
function check2D(nums){
  const n5 = nums.slice(0,5);
  const odd=n5.filter(n=>n%2!==0).length,low=n5.filter(n=>n<=25).length;
  return selectedMatrix.has(odd+'_'+low);
}

function getDynamicParams(machine, bal) {
  const mbDraws = ALL_DRAWS.filter(d => d.machine === machine && d.bal === bal);
  if (mbDraws.length < 10) {
    return { somMin: 90, somMax: 180, idealOdd: [2,3], idealLow: [2,3] };
  }

  const sums = mbDraws.map(d => d.nums.reduce((a,b) => a+b, 0));
  const avg = sums.reduce((a,b) => a+b, 0) / sums.length;
  const std = Math.sqrt(sums.map(s => (s-avg)**2).reduce((a,b) => a+b, 0) / sums.length);
  const somMin = Math.max(50, Math.round(avg - 1.5 * std));
  const somMax = Math.min(220, Math.round(avg + 1.5 * std));

  const oddCounts = mbDraws.map(d => d.nums.filter(n => n%2!==0).length);
  const oddFreq = {};
  oddCounts.forEach(c => oddFreq[c] = (oddFreq[c]||0) + 1);
  const topOdd = Object.entries(oddFreq).sort((a,b) => b[1]-a[1]).slice(0,2).map(e => parseInt(e[0]));

  const lowCounts = mbDraws.map(d => d.nums.filter(n => n<=25).length);
  const lowFreq = {};
  lowCounts.forEach(c => lowFreq[c] = (lowFreq[c]||0) + 1);
  const topLow = Object.entries(lowFreq).sort((a,b) => b[1]-a[1]).slice(0,2).map(e => parseInt(e[0]));

  return { somMin, somMax, idealOdd: topOdd, idealLow: topLow, avg: Math.round(avg), std: Math.round(std), count: mbDraws.length };
}

function checkSom(nums){
  const n5 = nums.slice(0,5);
  const s = n5.reduce((a,b)=>a+b,0);
  const params = getDynamicParams(currentMachine, currentBal);
  const somMinEl=document.getElementById('somMin'),somMaxEl=document.getElementById('somMax');
  const min = somMinEl ? parseInt(somMinEl.value) : params.somMin;
  const max = somMaxEl ? parseInt(somMaxEl.value) : params.somMax;
  return s>=min && s<=max;
}
function checkConsec(nums){
  const n5 = nums.slice(0,5);
  if(!document.getElementById('consecToggle').checked) return true;
  const s=[...n5].sort((a,b)=>a-b);let run=1;
  for(let i=1;i<s.length;i++){if(s[i]===s[i-1]+1)run++;else run=1;if(run>=3)return false;}
  return true;
}
function checkOverlap(nums, prevTickets){
  if(maxOverlap>=99) return true;
  for(const prev of prevTickets){
    const overlap=nums.filter(n=>prev.includes(n)).length;
    if(overlap>maxOverlap) return false;
  }
  const allPrevNums = prevTickets.flat();
  for(const n of nums){
    const count = allPrevNums.filter(p => p===n).length;
    if(count > maxOverlap) return false;
  }
  return true;
}

function pickWithFilters(hp,ap,hc,ac,prevTickets,extraNums=0){
  for(let a=0;a<200;a++){
    const h=weightedPick(hp,hc),av=weightedPick(ap,ac);
    let nums=[...h,...av].map(x=>x.num);

    if(extraNums>0){
      const allPool=[...hp,...ap].map(x=>x.num).filter(n=>!nums.includes(n));
      for(let e=0;e<extraNums&&allPool.length>0;e++){
        const idx=Math.floor(Math.random()*allPool.length);
        nums.push(allPool.splice(idx,1)[0]);
      }
    }

    if(check2D(nums.slice(0,5))&&checkSom(nums.slice(0,5))&&checkConsec(nums.slice(0,5))&&checkOverlap(nums,prevTickets)){
      nums.sort((a,b)=>a-b);
      const odd=nums.filter(n=>n%2!==0).length,low=nums.filter(n=>n<=25).length;
      return{h,a:av,nums,odd,even:nums.length-odd,low,high:nums.length-low,som:nums.reduce((a,b)=>a+b,0),ok:true};
    }
  }
  const h=weightedPick(hp,hc),av=weightedPick(ap,ac);
  let nums=[...h,...av].map(x=>x.num);
  if(extraNums>0){
    const allPool=[...hp,...ap].map(x=>x.num).filter(n=>!nums.includes(n));
    for(let e=0;e<extraNums&&allPool.length>0;e++){
      const idx=Math.floor(Math.random()*allPool.length);
      nums.push(allPool.splice(idx,1)[0]);
    }
  }
  nums.sort((a,b)=>a-b);
  const odd=nums.filter(n=>n%2!==0).length,low=nums.filter(n=>n<=25).length;
  return{h,a:av,nums,odd,even:nums.length-odd,low,high:nums.length-low,som:nums.reduce((a,b)=>a+b,0),ok:false,fallback:true};
}


// =====================
// MATRIX RENDER
// =====================
function renderMatrix(){
  const grid=document.getElementById('matrixGrid');
  if(!grid) return;
  let html='<div class="matrix-header"></div>';
  [1,2,3,4].forEach(l=>html+=`<div class="matrix-header">${l}L+${5-l}H</div>`);
  [1,2,3,4].forEach(o=>{
    html+=`<div class="matrix-row-label">${o}o+${5-o}e</div>`;
    [1,2,3,4].forEach(l=>{
      const key=o+'_'+l,d=MATRIX_DATA[key],pct=d?d.pct:0,on=selectedMatrix.has(key);
      const bg=on?`hsl(100,${40+pct*2}%,${90-pct}%)`:'#f8f8f6';
      html+=`<div class="matrix-cell ${on?'on':'off'}" onclick="toggleMatrix('${key}')" style="background:${bg};">
        <span class="cell-pct" style="color:${on?'#3B6D11':'#bbb'}">${d?d.pct+'%':'—'}</span>
        <span class="cell-count" style="color:${on?'#5a8a30':'#ccc'}">${d?d.count+'x':''}</span>
      </div>`;
    });
  });
  grid.innerHTML=html;
  const cov=Array.from(selectedMatrix).reduce((s,k)=>s+(MATRIX_DATA[k]?.count||0),0);
  setElText('matrixCoverage', `Coverage: ${(cov/104*100).toFixed(0)}%`);
  setElText('matrixDetail', `${selectedMatrix.size} patterns active · 104 draws 2025`);
  const r2d = document.getElementById('rule2D');
  if(r2d) r2d.textContent=selectedMatrix.size+' of 16';
}
function toggleMatrix(key){
  if(selectedMatrix.has(key)){if(selectedMatrix.size>1)selectedMatrix.delete(key);}
  else selectedMatrix.add(key);
  renderMatrix();
}


// =====================
// OVERLAP
// =====================
function setOverlap(n){
  maxOverlap=n;
  document.querySelectorAll('.overlap-btn').forEach((b,i)=>{
    const vals=[0,1,2,3,99];
    b.classList.toggle('active',vals[i]===n);
  });
  const labels={0:'No overlap allowed',1:'Max 1 overlapping number',2:'Max 2 overlapping numbers',3:'Max 3 overlapping numbers',99:'No restriction'};
  document.getElementById('overlapLabel').textContent=labels[n]||'';
  document.getElementById('ruleOverlap').textContent=n===99?'geen':('max '+n);
  document.getElementById('overlapStat').textContent=n===99?'Uitgeschakeld':'Active';
}


// =====================
// MACHINE/BAL SELECTOR
// =====================
function selectMachineBal(machine, bal, btn) {
  currentMachine = machine;
  currentBal = bal;
  document.querySelectorAll('.mb-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const weight = getWeight(machine, bal);
  const mbCount = ALL_DRAWS.filter(d => d.machine === machine && d.bal === bal).length;
  document.getElementById('machineBadge').textContent = `M${machine}/B${bal}`;
  updateAll();
  renderMatrix();
  updateSom();
  updateConsec();
  selectTickets(6);
  renderRendement();
}


// =====================
// UPDATE UI
// =====================
function setEl(id, prop, val) {
  const el = document.getElementById(id);
  if (el) el[prop] = val;
}
function setElText(id, val) { setEl(id, 'textContent', val); }
function setElHTML(id, val) { setEl(id, 'innerHTML', val); }

function updateAll(){
  const sliderLow = document.getElementById('sliderLow');
  const sliderHigh = document.getElementById('sliderHigh');
  if(sliderLow) threshLow_v=parseInt(sliderLow.value);
  if(sliderHigh) threshHigh_v=parseInt(sliderHigh.value);
  if(threshLow_v>threshHigh_v){threshHigh_v=threshLow_v+1; if(sliderHigh) sliderHigh.value=threshHigh_v;}
  if(document.getElementById('valLow')) document.getElementById('valLow').textContent=threshLow_v;
  if(document.getElementById('valHigh')) document.getElementById('valHigh').textContent=threshHigh_v;

  if(typeof defaultThreshLow!=='undefined' && typeof defaultThreshHigh!=='undefined'){
    const changed=(threshLow_v!==defaultThreshLow||threshHigh_v!==defaultThreshHigh);
    const w=document.getElementById('paramWarnSlider');
    if(w) w.classList.toggle('show',changed);
  }

  const draws=ALL_DRAWS.filter(d=>d.machine===currentMachine&&d.bal===currentBal);
  const weighted=getWeightedDraws(currentMachine,currentBal);
  const weight=getWeight(currentMachine,currentBal);
  const hp=buildPool('nums','hot'),ap=buildPool('nums','avg'),cp=buildPool('nums','cold'),sp=buildPool('stars','star');
  const dist=getPickDist();
  const avg=(draws.length*5/50).toFixed(1);
  setElText('avgDisp', avg);
  setElText('totalDraws', `${ALL_DRAWS.length} totaal, ${draws.length} M${currentMachine}/B${currentBal} · weight ×${weight}`);
  setElText('machineLabel', 'M'+currentMachine+'/B'+currentBal);
  setElText('machineBadge', 'M'+currentMachine+'/B'+currentBal);
  setElText('machineTag', 'M'+currentMachine+'/B'+currentBal+' · '+draws.length+' draws · ×'+weight);
  const somLabel = document.getElementById('somStatLabel');
  if(somLabel) somLabel.textContent = `${weighted.length} weighted draws · M${currentMachine}/B${currentBal} ×${weight}`;
  setElHTML('ruleMain', `<span style="color:#0C447C;">${dist.hot}</span>h+<span style="color:#7a5c1e;">${dist.avg}</span>a`);
  setElText('s-hot', hp.length);
  setElText('s-avg', ap.length);
  setElText('s-star', sp.length);
  setElText('s-cold', cp.length);
  setElHTML('poolPills',
    `<span class="pill pill-hot">Hot ${hp.length} (&gt;${threshHigh_v}×)</span>`+
    `<span class="pill pill-avg">Avg ${ap.length} (${threshLow_v}–${threshHigh_v}×)</span>`+
    `<span class="pill pill-cold">Cold ${cp.length} (&lt;${threshLow_v}×)</span>`);
  const{top3,top5,top6,hotStars,avgStars,coldStars,starData,combis,combis3,combis4,avgFreq}=getStarStrategy();
  const profile = typeof getActiveProfile === 'function' ? getActiveProfile() : {stars:2};
  const starsInProfile = profile.stars || 2;
  const displayCombis = starsInProfile >= 4 ? combis4.slice(0,6) : starsInProfile >= 3 ? combis3.slice(0,6) : combis.slice(0,3);

  const starTitle = document.getElementById('starStratTitle');
  const starSub = document.getElementById('starSub');
  const ruleStarCount = document.getElementById('ruleStarCount');
  if(starTitle) starTitle.textContent = 'Stars Strategy — ' + (STAR_TIER_MODE === 'rank' ? 'Gespreid (3 hot · 6 avg · 3 cold)' : 'Standaard (±30%)') + ' · M/B specific';
  if(starSub) starSub.innerHTML =
    `<span style="color:#C0392B;font-weight:500;">🔥 Hot: ${hotStars.length > 0 ? hotStars.map(s=>'★'+s).join(' · ') : '—'}</span><br>` +
    `<span style="color:#E67E22;font-weight:500;">📊 Average: ${avgStars.length > 0 ? avgStars.map(s=>'★'+s).join(' · ') : '—'}</span><br>` +
    `<span style="color:#888;font-weight:500;">❄️ Cold: ${coldStars.length > 0 ? coldStars.map(s=>'★'+s).join(' · ') : '—'}</span>`;
  if(ruleStarCount) ruleStarCount.textContent = starsInProfile >= 4 ? 'Top 6' : starsInProfile >= 3 ? 'Top 5' : 'Top 3';

  setElHTML('starCombis', displayCombis.map((c,i)=>`
    <div class="star-combi"><span class="star-combi-label">Combi ${i+1}:</span>
    ${c.map(s=>{
      const isHot = hotStars.includes(s);
      const isAvg = avgStars.includes(s);
      const bg = isHot ? '#C0392B' : isAvg ? '#E67E22' : '#fff4e6';
      const color = isHot || isAvg ? '#fff' : '#8a4510';
      const border = isHot ? '#C0392B' : isAvg ? '#E67E22' : '#e8922a';
      return `<div class="ball ball-star" style="width:34px;height:34px;font-size:12px;background:${bg};color:${color};border-color:${border};display:inline-flex;align-items:center;justify-content:center;line-height:1;">${s}</div>`;
    }).join('')}</div>`).join('') +
    `<div style="font-size:10px;color:#aaa;margin-top:8px;display:flex;gap:12px;">
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;border-radius:50%;background:#C0392B;display:inline-block;"></span>Hot</span>
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;border-radius:50%;background:#E67E22;display:inline-block;"></span>Avg</span>
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;border-radius:50%;background:#fff4e6;border:1px solid #e8922a;display:inline-block;"></span>Cold</span>
    </div>`);
  if(document.getElementById('pane-freq') && document.getElementById('pane-freq').classList.contains('active')) renderFreq();
  updatePerformanceBadge();
}

function updatePerformanceBadge() {
  const mbDraws = ALL_DRAWS.filter(d => d.machine === currentMachine && d.bal === currentBal);
  const badge = document.getElementById('performanceBadge');
  if (mbDraws.length < 3) { if (badge) badge.style.display = 'none'; return; }

  const results = mbDraws.map(draw => {
    const weighted = getWeightedDraws(draw.machine, draw.bal);
    const freq = {};
    for(let n=1;n<=50;n++) freq[n]=0;
    weighted.forEach(d => d.nums.forEach(n => freq[n]++));
    const total = weighted.length;
    const threshLow = Math.round((total*5/50) * 0.80);
    const pool = [];
    for(let n=1;n<=50;n++) if(freq[n] >= threshLow) pool.push(n);
    const inPool = draw.nums.filter(n => pool.includes(n));
    return { pct: Math.round((inPool.length / draw.nums.length) * 100), date: draw.date };
  });

  const pcts = results.map(r => r.pct);
  const avgPct = Math.round(pcts.reduce((a,b) => a+b, 0) / pcts.length);
  const good = pcts.filter(p => p >= 80).length;
  const perfect = pcts.filter(p => p === 100).length;

  const last10 = results.slice(0, 10);
  const last10avg = Math.round(last10.reduce((a,r) => a+r.pct, 0) / last10.length);
  const last2above70 = last10.length >= 2 && last10[0].pct >= 70 && last10[1].pct >= 70;

  if (badge) badge.style.display = '';
  const perfPct = document.getElementById('perfPct');
  const perfDraws = document.getElementById('perfDraws');
  const perfMachine = document.getElementById('perfMachine');
  const perfDetail = document.getElementById('perfDetail');
  if (perfPct) perfPct.textContent = avgPct + '%';
  if (perfDraws) perfDraws.textContent = mbDraws.length;
  if (perfMachine) perfMachine.textContent = `M${currentMachine}/B${currentBal}`;
  if (perfDetail) perfDetail.textContent = `${good} of ${mbDraws.length} draws ≥80% · ${perfect}× fully matched`;

  const trendEl = document.getElementById('poolCoverageTrend');
  if (trendEl) {
    const bars = last10.map(r => {
      const color = r.pct >= 80 ? '#2E7D32' : r.pct >= 60 ? '#E67E22' : '#A32D2D';
      const h = Math.max(8, Math.round(r.pct * 0.35));
      const dateParts = r.date.split(' ');
      const dateLabel = dateParts.length >= 2 ? `${dateParts[0]} ${dateParts[1]}` : r.date;
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex:1;">
        <span style="font-size:9px;color:#555;font-weight:600;">${r.pct}%</span>
        <div style="width:100%;max-width:24px;height:${h}px;background:${color};border-radius:2px 2px 0 0;"></div>
        <span style="font-size:8px;color:#aaa;text-align:center;line-height:1.2;">${dateLabel}</span>
      </div>`;
    }).join('');

    const signal = last2above70
      ? `<div style="background:#f0f8ec;border:1px solid #c8e0b8;border-radius:6px;padding:6px 10px;font-size:11px;color:#2E7D32;margin-top:8px;">
          🎯 <strong>Signal: Consider 6 tickets!</strong> Last 2 draws both >70% (${last10[1].pct}% + ${last10[0].pct}%)
        </div>`
      : `<div style="font-size:10px;color:#aaa;margin-top:6px;">Signal for 6 tickets: need 2 consecutive draws >70% · Last: ${last10[0]?.pct||'—'}%</div>`;

    trendEl.innerHTML = `
      <div style="font-size:11px;font-weight:600;color:#555;margin-bottom:8px;">
        Pool coverage — last ${last10.length} draws &nbsp;·&nbsp; Avg: <span style="color:${last10avg>=70?'#2E7D32':'#E67E22'}">${last10avg}%</span>
      </div>
      <div style="display:flex;align-items:flex-end;gap:3px;height:64px;border-bottom:1px solid #e8e8e4;padding-bottom:4px;">${bars}</div>
      ${signal}`;
  }
}

function updateSom(){
  const params = getDynamicParams(currentMachine, currentBal);
  const somMinEl = document.getElementById('somMin');
  const somMaxEl = document.getElementById('somMax');
  if(!somMinEl || !somMaxEl) return;

  somMinEl.min = Math.max(30, params.somMin - 30);
  somMinEl.max = params.somMax - 20;
  somMaxEl.min = params.somMin + 20;
  somMaxEl.max = Math.min(250, params.somMax + 30);

  let min=parseInt(somMinEl.value), max=parseInt(somMaxEl.value);

  if(min===90 && max===180) {
    somMinEl.value = params.somMin;
    somMaxEl.value = params.somMax;
    min = params.somMin;
    max = params.somMax;
  }

  if(min>max-20){min=max-20; somMinEl.value=min;}
  document.getElementById('somMinVal').textContent=min;
  document.getElementById('somMaxVal').textContent=max;

  const hint = document.getElementById('somDynamicHint');
  if(hint && params.count >= 10) {
    hint.textContent = `M${currentMachine}/B${currentBal}: avg ${params.avg} ± ${params.std} (${params.count} draws)`;
    hint.style.display = 'block';
  } else if(hint) {
    hint.style.display = 'none';
  }
  const ruleSom = document.getElementById('ruleSom');
  const somDetail = document.getElementById('somDetail');
  if(ruleSom) ruleSom.textContent=min+'–'+max;
  const draws=ALL_DRAWS.filter(d=>d.machine===currentMachine&&d.bal===currentBal);
  const fits=draws.filter(d=>{const s=d.nums.reduce((a,b)=>a+b,0);return s>=min&&s<=max;}).length;
  if(somDetail) somDetail.textContent=`${fits} of ${draws.length} draws in range (${draws.length>0?(fits/draws.length*100).toFixed(0):0}%)`;
}

function updateConsec(){
  document.getElementById('consecLabel').textContent=document.getElementById('consecToggle').checked
    ?'Consecutive filter active — no 3+ consecutive':'Consecutive filter disabled';
}


// =====================
// GENERATE
// =====================
function nextDrawDate(){
  const d=new Date(),days=['zo','ma','di','wo','do','vr','za'],months=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
  let nd=new Date(d);
  for(let i=0;i<=7;i++){const wd=nd.getDay();if((wd===2||wd===5)&&(i>0||nd.getHours()<21))break;nd.setDate(nd.getDate()+1);}
  return`${days[nd.getDay()]} ${nd.getDate()} ${months[nd.getMonth()]}`;
}

function getNextDrawDateISO(){
  const d=new Date();
  let nd=new Date(d);
  for(let i=0;i<=7;i++){
    const wd=nd.getDay();
    if((wd===2||wd===5)&&(i>0||nd.getHours()<21)) break;
    nd.setDate(nd.getDate()+1);
  }
  return nd.toISOString().split('T')[0];
}

function selectTickets(n){
  numTickets=n;
  document.querySelectorAll('.sel-btn').forEach((b,i)=>b.classList.toggle('active',i===n-1));
  const profile = typeof getActiveProfile === 'function' ? getActiveProfile() : {nums:5,stars:2};
  const costs = {5:2.5, 6:5, 7:14, 8:35};
  const costPerTicket = costs[profile.nums] || 2.5;
  const total = (n * costPerTicket).toFixed(2).replace('.',',');
  setElHTML('inzetInfo', `${n} ticket${n>1?'s':''} · <strong>€${total}</strong>${profile.nums>5?' (system play)':''}`);
  setElText('genBtn', `Generate ${n} ticket${n>1?'s':''}`);
  renderEmpty(n);
}

function renderEmpty(n){
  const g=document.getElementById('ticketsGrid');g.innerHTML='';
  const p = typeof getActiveProfile === 'function' ? getActiveProfile() : {nums:5,stars:2};
  for(let i=1;i<=n;i++){
    const d=document.createElement('div');d.className='ticket';
    d.innerHTML=`<div class="ticket-header"><span class="ticket-num">Ticket ${i}</span><span>—</span></div>
      <div class="balls">${Array(p.nums).fill(0).map(()=>`<div class="ball ball-empty">?</div>`).join('')}<span class="sep">+</span>${Array(p.stars).fill(0).map(()=>`<div class="ball ball-empty">?</div>`).join('')}</div>`;
    g.appendChild(d);
  }
}

function generateAll(){
  const hasSession = currentSession || (typeof supabaseClient !== 'undefined' && window._pmLoggedIn);
  if (!hasSession) {
    const genBtn = document.getElementById('genBtn');
    const loginPrompt = document.getElementById('loginPrompt');
    if (genBtn) genBtn.style.display = 'none';
    if (loginPrompt) loginPrompt.style.display = 'block';
    return;
  }

  const nd = nextDrawDate();
  const g = document.getElementById('ticketsGrid');
  g.innerHTML = '';
  playedTickets = [];

  const { combis } = getStarStrategy();

  // Genereer consensus tickets (Monte Carlo) — 6 tickets
  const consensus = generateConsensusTickets();

  if (consensus) {
    const { t1, t2, t3, t4, t5, t6, mcA, mcB, mcD } = consensus;
    const strictCount = getStrictDraws(currentMachine, currentBal).length;
    const tickets = [t1, t2, t3, t4, t5, t6];

    // Sterren diversificatie: minstens 8 unieke sterren over 6 tickets
    const starCombis = diversifyStars(combis.length >= 3 ? combis : [...combis, [1,2],[3,4],[5,6],[7,8],[9,10],[11,12]], 6, 8);

    tickets.forEach((t, i) => {
      playedTickets.push({ nums: t.nums, stars: starCombis[i] });
    });

    // Ticket configuraties: label, kleur, achtergrond, beschrijving
    const ticketConfigs = [
      { label: `STRICT M${currentMachine}/B${currentBal}`, color: '#0C447C', bg: '#e8f0fb', desc: `${strictCount} M/B draws · 15 runs` },
      { label: `WEIGHTED ×${getWeight(currentMachine, currentBal)}`, color: '#3B6D11', bg: '#f0f8ec', desc: `${getWeightedDraws(currentMachine, currentBal).length} weighted draws · 15 runs` },
      { label: 'STRICT 2e LAAG', color: '#5B2D8E', bg: '#f3eefb', desc: 'Rank 6-15 consensus · max 2 overlap T1+T2' },
      { label: 'HISTORISCH', color: '#A0522D', bg: '#fdf0e8', desc: 'Breed 2025+ · max 2 overlap T1-T3' },
      { label: 'WHEEL 1', color: '#8B6914', bg: '#f5f0e0', desc: 'Minimaliseert overlap T1-T4' },
      { label: 'WHEEL 2', color: '#1A6B6B', bg: '#e8f5f5', desc: 'Minimaliseert overlap T1-T5' },
    ];

    tickets.forEach((t, i) => {
      const cfg = ticketConfigs[i];
      const sc = starCombis[i];
      const prevNums = tickets.slice(0, i).map(x => x.nums);
      const overlapInfo = prevNums.length > 0
        ? `Overlap prev: ${tickets.slice(0, i).map((pt, pi) => {
            const ov = t.nums.filter(n => pt.nums.includes(n));
            return ov.length > 0 ? `T${pi+1}:${ov.join(',')}` : `T${pi+1}:—`;
          }).join(' ')}`
        : '';

      const div = document.createElement('div');
      div.className = 'ticket ticket-card';
      div.style.borderLeft = `3px solid ${cfg.color}`;
      div.innerHTML = `
        <div class="ticket-header">
          <span class="ticket-num">Ticket ${i+1} <span style="font-size:9px;background:${cfg.bg};color:${cfg.color};padding:1px 5px;border-radius:3px;">${cfg.label}</span></span>
          <span>${nd}</span>
        </div>
        <div class="balls">
          ${t.nums.map(n => {
            const inPrev = prevNums.some(pt => pt.includes(n));
            return `<div class="ball ball-num" style="background:${inPrev ? '#888' : cfg.color};color:#fff;border-color:${cfg.color};">${n}</div>`;
          }).join('')}
          <span class="sep">+</span>
          ${sc.map(s => `<div class="ball ball-star">${s}</div>`).join('')}
        </div>
        <div class="ticket-tags">
          <span class="ttag ${t.fallback ? 'ttag-w' : 'ttag-g'}">${t.fallback ? '~ Fallback' : '✓ Consensus'}</span>
          <span class="ttag ttag-b">Som: ${t.nums.reduce((a,b)=>a+b,0)}</span>
          <span class="ttag ttag-o">★ ${sc.join('-')}</span>
          <span class="ttag" style="background:${cfg.bg};color:${cfg.color};">${cfg.desc}</span>
          ${overlapInfo ? `<span class="ttag" style="background:#f8f8f6;color:#888;font-size:9px;">${overlapInfo}</span>` : ''}
        </div>`;
      g.appendChild(div);
    });

  } else {
    // Fallback: klassieke generatie als consensus mislukt
    const hp=buildPool('nums','hot'),ap=buildPool('nums','avg');
    const dist=getPickDist();
    let effectiveHp = hp, effectiveAp = ap;
    let effectiveHot = dist.hot, effectiveAvg = dist.avg;
    if(hp.length < dist.hot || ap.length < dist.avg) {
      const combined = [...hp, ...ap];
      effectiveHp = combined.slice(0, Math.ceil(combined.length/2));
      effectiveAp = combined.slice(Math.ceil(combined.length/2));
      effectiveHot = Math.min(dist.hot, effectiveHp.length);
      effectiveAvg = Math.min(dist.avg, effectiveAp.length);
    }
    const pickedNums = [];
    for(let t=1;t<=6;t++){
      const r=pickWithFilters(effectiveHp,effectiveAp,effectiveHot,effectiveAvg,pickedNums);
      const sc = combis[(t-1) % combis.length] || [1,2];
      pickedNums.push(r.nums);
      playedTickets.push({nums:r.nums,stars:sc});
      const div=document.createElement('div');div.className='ticket ticket-card';
      div.innerHTML=`
        <div class="ticket-header"><span class="ticket-num">Ticket ${t}</span><span>${nd} · ${dist.label}</span></div>
        <div class="balls">
          ${r.nums.map(n=>`<div class="ball ball-num ${r.h.map(x=>x.num).includes(n)?'ball-hot':'ball-avg'}">${n}</div>`).join('')}
          <span class="sep">+</span>
          ${sc.map(s=>`<div class="ball ball-star">${s}</div>`).join('')}
        </div>
        <div class="ticket-tags">
          <span class="ttag ${r.ok?'ttag-g':'ttag-w'}">${r.ok?'✓':'~'} ${r.odd}o+${r.even}e · ${r.low}L+${r.high}H</span>
          <span class="ttag ttag-b">Som: ${r.som}</span>
          <span class="ttag ttag-o">★ ${sc.join('-')}</span>
        </div>`;
      g.appendChild(div);
    }
  }

  document.getElementById('attemptInfo').textContent = `6 consensus tickets · Monte Carlo 15 runs · M${currentMachine}/B${currentBal}`;
  updatePoolOverlapBadge();
  buildTicketInputs();
}


// =====================
// POOL OVERLAP
// =====================
function updatePoolOverlapBadge() {
  const el = document.getElementById('poolOverlapBadge');
  if (!el || playedTickets.length === 0) return;

  const weighted = getWeightedDraws(currentMachine, currentBal);
  const freq = {};
  for(let n=1;n<=50;n++) freq[n]=0;
  weighted.forEach(d => d.nums.forEach(n => freq[n]++));
  const total = weighted.length;
  const threshLow = Math.round((total*5/50) * 0.80);
  const pool = [];
  for(let n=1;n<=50;n++) if(freq[n] >= threshLow) pool.push(n);

  const ticketNums = [...new Set(playedTickets.flatMap(t => t.nums))];
  const inPool = ticketNums.filter(n => pool.includes(n));
  const overlapPct = ticketNums.length > 0 ? Math.round((inPool.length / ticketNums.length) * 100) : 0;

  const color = overlapPct >= 80 ? '#2E7D32' : overlapPct >= 60 ? '#E67E22' : '#A32D2D';
  const status = overlapPct >= 80 ? '✓ Excellent' : overlapPct >= 60 ? '⚠ Good' : '✗ Low';

  el.style.display = 'block';
  el.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <div>
        <div style="font-size:11px;color:#555;font-weight:600;">🎯 ${overlapPct}% of your ticket numbers are in the optimizer pool</div>
        <div style="font-size:10px;color:#aaa;margin-top:2px;">${inPool.length} of ${ticketNums.length} unique numbers are hot/avg · pool size: ${pool.length}</div>
      </div>
      <div style="font-size:12px;font-weight:700;color:${color};">${status}</div>
    </div>
    ${overlapPct < 60 ? `<button onclick="generateAll()" style="margin-top:8px;font-size:11px;padding:5px 12px;background:#1a1a18;color:#fff;border:none;border-radius:4px;cursor:pointer;">↻ Regenerate tickets</button>` : ''}`;

  updatePoolTrending(el, overlapPct);
}

function updatePoolTrending(container, currentPct) {
  const mbDraws = ALL_DRAWS.filter(d => d.machine === currentMachine && d.bal === currentBal);
  if (mbDraws.length < 3) return;

  const last5 = mbDraws.slice(0, 5).map(draw => {
    const weighted = getWeightedDraws(draw.machine, draw.bal);
    const freq = {};
    for(let n=1;n<=50;n++) freq[n]=0;
    weighted.forEach(d => d.nums.forEach(n => freq[n]++));
    const threshLow = Math.round((weighted.length*5/50) * 0.80);
    const pool = [];
    for(let n=1;n<=50;n++) if(freq[n] >= threshLow) pool.push(n);
    const inPool = draw.nums.filter(n => pool.includes(n));
    return Math.round((inPool.length / draw.nums.length) * 100);
  });

  const recent = last5.slice(0, 2).reduce((a,b) => a+b, 0) / 2;
  const older = last5.slice(3, 5).reduce((a,b) => a+b, 0) / Math.max(last5.slice(3,5).length, 1);
  const diff = recent - older;
  const trend = diff > 5 ? '↑ Rising' : diff < -5 ? '↓ Falling' : '→ Stable';
  const trendColor = diff > 5 ? '#2E7D32' : diff < -5 ? '#A32D2D' : '#888';

  const trendEl = document.createElement('div');
  trendEl.style.cssText = 'font-size:10px;color:#aaa;margin-top:6px;padding-top:6px;border-top:1px solid #e8e8e4;';
  trendEl.innerHTML = `Pool coverage trend (last 5 draws): ${last5.map(p => `<strong style="color:${p>=80?'#2E7D32':p>=60?'#E67E22':'#A32D2D'}">${p}%</strong>`).join(' → ')} &nbsp; <span style="color:${trendColor};font-weight:600;">${trend}</span>`;
  container.appendChild(trendEl);
}


// =====================
// RESULTAAT INVOER
// =====================
function buildTicketInputs(){
  const container=document.getElementById('ticketInputs');
  container.innerHTML='';
  playedTickets.forEach((t,i)=>{
    const div=document.createElement('div');
    div.style.cssText='background:#f8f8f6;border:1px solid #e8e8e4;border-radius:8px;padding:8px 12px;';
    div.innerHTML=`<div style="font-size:11px;color:#888;margin-bottom:4px;">Ticket ${i+1}: ${t.nums.join(' ')} + ${t.stars.join(' ')}</div>
      <div style="font-size:11px;color:#aaa;">Stake: €2,50</div>`;
    container.appendChild(div);
  });
}

function addTicketInput(){
  const container=document.getElementById('ticketInputs');
  const div=document.createElement('div');
  div.style.cssText='display:flex;gap:6px;flex-wrap:wrap;align-items:center;';
  div.innerHTML=`<span style="font-size:11px;color:#888;min-width:55px;">Ticket ${container.children.length+1}:</span>
    ${[1,2,3,4,5].map(()=>`<input type="number" class="num-input manual-ticket-num" min="1" max="50" placeholder="nr">`).join('')}
    <span style="font-size:11px;color:#888;">+</span>
    ${[1,2].map(()=>`<input type="number" class="num-input manual-ticket-star" min="1" max="12" placeholder="★">`).join('')}`;
  container.appendChild(div);
}

function saveResult(){
  const dateVal=document.getElementById('resDate').value;
  const machine=parseInt(document.getElementById('resMachine').value);
  const bal=parseInt(document.getElementById('resBal').value);
  const numInputs=[...document.querySelectorAll('.res-num')].map(i=>parseInt(i.value)).filter(n=>!isNaN(n));
  const starInputs=[...document.querySelectorAll('.res-star')].map(i=>parseInt(i.value)).filter(n=>!isNaN(n));

  if(!dateVal||numInputs.length!==5||starInputs.length!==2||isNaN(machine)||isNaN(bal)){
    document.getElementById('saveMsg').textContent='⚠ Vul alle velden correct in (datum, 5 nummers, 2 sterren, machine, balset)';
    document.getElementById('saveMsg').style.color='#A32D2D';
    return;
  }

  const d=new Date(dateVal);
  const months=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
  const dateStr=`${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;

  const machineChanged=(machine!==currentMachine||bal!==currentBal);
  if(machineChanged){
    document.getElementById('machineAlert').style.display='block';
    document.getElementById('machineAlertText').innerHTML=
      `Machine/Balset gewijzigd of <strong>M${currentMachine}/B${currentBal}</strong> naar <strong>M${machine}/B${bal}</strong>.<br>
      De generator is automatisch omgeschakeld.`;
    currentMachine=machine;
    currentBal=bal;
    updateAll();
  }

  const newDraw={date:dateStr,nums:numInputs.sort((a,b)=>a-b),stars:starInputs.sort((a,b)=>a-b),machine,bal};
  ALL_DRAWS.unshift(newDraw);

  const tickets=playedTickets.length>0?playedTickets:[];
  let bestPrize=0, bestHits={nums:0,stars:0};
  tickets.forEach(t=>{
    const numH=t.nums.filter(n=>numInputs.includes(n)).length;
    const starH=t.stars.filter(s=>starInputs.includes(s)).length;
    const prize=getPrize(numH,starH);
    if(prize>bestPrize||(prize===0&&numH>bestHits.nums)){
      bestPrize=prize;bestHits={nums:numH,stars:starH};
    }
  });

  rendementHistory.unshift({
    date:dateStr,
    drawNums:numInputs,
    drawStars:starInputs,
    tickets,
    inzet:tickets.length*2.5,
    prize:bestPrize,
    hits:bestHits,
    machine,bal
  });

  document.getElementById('saveMsg').textContent=`✓ Trekking ${dateStr} opgeslagen! Dataset nu ${ALL_DRAWS.length} draws.`;
  document.getElementById('saveMsg').style.color='#3B6D11';
  document.getElementById('lastDraw').textContent=`${dateStr} — ${numInputs.join(' ')} + ${starInputs.join(' ')}`;

  updateAll();
  renderRendement();
  setTimeout(()=>document.getElementById('saveMsg').textContent='',3000);
}


// =====================
// RENDEMENT
// =====================
function renderRendement(){
  const totalInzet=rendementHistory.reduce((s,r)=>s+r.inzet,0);
  const totalPrize=rendementHistory.reduce((s,r)=>s+(r.prize==='JACKPOT'?0:r.prize||0),0);
  const rend=totalInzet>0?(totalPrize/totalInzet*100).toFixed(1):'—';

  document.getElementById('r-inzet').textContent='€'+totalInzet.toFixed(2).replace('.',',');
  document.getElementById('r-opbrengst').textContent='€'+totalPrize.toFixed(2).replace('.',',');
  document.getElementById('r-rendement').textContent=rend+'%';
  document.getElementById('r-rendement').className='rcard-val '+(parseFloat(rend)>=100?'rcard-green':'rcard-red');

  if(rendementHistory.length===0){
    document.getElementById('historyBody').innerHTML='<tr><td colspan="5" style="text-align:center;color:#bbb;padding:20px;">Nog geen resultaten ingevoerd</td></tr>';
    return;
  }

  document.getElementById('historyBody').innerHTML=rendementHistory.map(r=>{
    const ticketBalls=r.tickets.length>0
      ?r.tickets.map(t=>
        t.nums.map(n=>`<span class="mini-ball ${r.drawNums.includes(n)?'mb-hit':'mb-miss'}">${n}</span>`).join('')+
        t.stars.map(s=>`<span class="mini-ball ${r.drawStars.includes(s)?'mb-star-hit':'mb-star'}">${s}</span>`).join('')
      ).join('<br>')
      :'—';
    const drawBalls=r.drawNums.map(n=>`<span class="mini-ball mb-hit">${n}</span>`).join('')+
      r.drawStars.map(s=>`<span class="mini-ball mb-star">${s}</span>`).join('');
    const prizeVal=r.prize>0?`<span style="color:#3B6D11;font-weight:500;">€${r.prize}</span>`:
      r.prize==='JACKPOT'?'<span style="color:#3B6D11;font-weight:500;">JACKPOT!</span>':
      '<span style="color:#bbb;">—</span>';
    const hitBadge=r.hits.nums>=3?'pb-win':'pb-lose';
    return`<tr>
      <td style="white-space:nowrap;font-size:11px;">${r.date}<br><span style="color:#bbb;font-size:10px;">M${r.machine}/B${r.bal}</span></td>
      <td>${drawBalls}</td>
      <td style="font-size:10px;">${ticketBalls}</td>
      <td><span class="prize-badge ${hitBadge}">${r.hits.nums}+${r.hits.stars}★</span></td>
      <td>${prizeVal}</td>
    </tr>`;
  }).join('');
}


// =====================
// FREQ + SCORES
// =====================
function renderFreq(){
  const field=document.getElementById('freqField').value,sort=document.getElementById('freqSort').value;
  const{freq,maxN,total}=getFreqData(field);
  const maxCount=Math.max(...Array.from({length:maxN},(_,i)=>freq[i+1])||[1]);
  const avgLine=field==='stars'?(total*2)/12:(total*5)/50;
  let nums=Array.from({length:maxN},(_,i)=>i+1);
  if(sort==='desc') nums.sort((a,b)=>freq[b]-freq[a]||a-b);
  else if(sort==='asc') nums.sort((a,b)=>freq[a]-freq[b]||a-b);
  const linePos=maxCount>0?(avgLine/maxCount*100).toFixed(1):0;
  const avg=(total*5)/50;
  const lo=Math.round(avg*0.67),hi=Math.round(avg*1.33);
  document.getElementById('freqLegend').innerHTML=field==='nums'
    ?`<span><span class="freq-dot" style="background:#378ADD;"></span>Hot (&gt;${hi}×)</span>
      <span><span class="freq-dot" style="background:#d4a840;"></span>Average (${lo}–${hi}×)</span>
      <span><span class="freq-dot" style="background:#e05555;"></span>Cold (&lt;${lo}×)</span>`
    :`<span><span class="freq-dot" style="background:#e8922a;"></span>Lucky Stars</span>`;
  document.getElementById('freqChart').innerHTML=nums.map(n=>{
    const c=freq[n],pct=maxCount>0?(c/maxCount*100).toFixed(1):0;
    const color=field==='stars'?'#e8922a':c>hi?'#378ADD':c>=lo?'#d4a840':'#e05555';
    return`<div class="bar-row"><div class="bar-num">${n}</div><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color};"></div><div class="bar-avg-line" style="left:${linePos}%;"></div></div><div class="bar-count">${c}</div></div>`;
  }).join('');
}

let cst='hot';
function showScoreTab(t){
  cst=t;
  document.querySelectorAll('.stab').forEach(b => b.classList.remove('active'));
  event.target.classList.add('active');
  renderScoreTable();
}
function renderScoreTable(){
  const isStar=cst==='star', isCold=cst==='cold', isHot=cst==='hot';
  const field=isStar?'stars':'nums';
  const tier=isStar?'star':isHot?'hot':isCold?'cold':'avg';
  const pool=buildPool(field,tier).sort((a,b)=>b.score-a.score);
  const draws=ALL_DRAWS.filter(d=>d.machine===currentMachine&&d.bal===currentBal);
  const maxScore=pool[0]?.score||1,total=pool.length;
  const bc=isStar?'sball-star':isHot?'sball-hot':isCold?'sball-cold':'sball-avg';
  function qp(i){if(i<Math.ceil(total*.25))return`<span class="q-high">High</span>`;if(i<Math.ceil(total*.5))return`<span class="q-mid">Mid</span>`;if(i<Math.ceil(total*.75))return`<span class="q-low">Low</span>`;return`<span class="q-rest">Rest</span>`;}
  function ac(s){return s>=1.5?'overdue':s>=0.8?'normal':'fresh';}
  document.getElementById('scoreTable').innerHTML=pool.length===0
    ?`<div style="color:#bbb;font-size:12px;padding:1rem 0;">Geen nummers in deze pool.</div>`
    :`<table><thead><tr><th>Rank</th><th>Nr</th><th>Freq</th><th>Interval</th><th>Afwezig</th><th>Score</th><th>Quote</th></tr></thead>
    <tbody>${pool.map((r,i)=>{const bw=Math.round(r.score/maxScore*80);const iv=(draws.length/r.freq).toFixed(1);const ab=draws.findIndex(d=>(isStar?d.stars:d.nums).includes(r.num));const al=ab===0?'laatste':ab+' geleden';
    return`<tr><td style="color:#bbb;font-size:11px;">${i+1}</td><td><div class="sball ${bc}">${r.num}</div></td><td>${r.freq}×</td><td>${iv}</td><td class="${ac(r.score)}">${al}</td><td><div class="score-bar-wrap"><div class="score-bar" style="width:${bw}px;"></div><span style="font-size:11px;" class="${ac(r.score)}">${r.score.toFixed(2)}</span></div></td><td>${qp(i)}</td></tr>`}).join('')}</tbody></table>`;
}

let currentAnalyseTab = 'hot';

function showAnalyseTab(t) {
  currentAnalyseTab = t;
  ['hot','avg','cold','star','history'].forEach(tab => {
    const btn = document.getElementById('atab-' + tab);
    if (btn) btn.classList.toggle('active', tab === t);
  });

  const freqControls = document.getElementById('freqControls');
  const freqChart = document.getElementById('freqChart');
  const freqLegend = document.getElementById('freqLegend');
  const historyPane = document.getElementById('pane-history');

  if (t === 'history') {
    if (freqControls) freqControls.style.display = 'none';
    if (freqChart) freqChart.style.display = 'none';
    if (freqLegend) freqLegend.style.display = 'none';
    if (historyPane) historyPane.style.display = 'block';
    renderDrawHistory();
    return;
  }

  if (freqControls) freqControls.style.display = '';
  if (freqChart) freqChart.style.display = '';
  if (freqLegend) freqLegend.style.display = '';
  if (historyPane) historyPane.style.display = 'none';

  if (t === 'star') {
    renderFreqFiltered('stars', null);
  } else {
    renderFreqFiltered('nums', t);
  }
}

function renderDrawHistory() {
  const el = document.getElementById('historyTable');
  const label = document.getElementById('historyMbLabel');
  if (!el) return;

  if (label) label.textContent = `M${currentMachine}/B${currentBal}`;

  const mbDraws = ALL_DRAWS.filter(d => d.machine === currentMachine && d.bal === currentBal);
  if (mbDraws.length === 0) {
    el.innerHTML = '<div style="color:#bbb;font-size:12px;padding:1rem 0;">No draws found for this machine/ball combination.</div>';
    return;
  }

  const rows = mbDraws.map(draw => {
    const weighted = getWeightedDraws(draw.machine, draw.bal);
    const freq = {};
    for(let n=1;n<=50;n++) freq[n]=0;
    weighted.forEach(d => d.nums.forEach(n => freq[n]++));
    const threshLow = Math.round((weighted.length*5/50) * 0.80);
    const pool = [];
    for(let n=1;n<=50;n++) if(freq[n] >= threshLow) pool.push(n);
    const inPool = draw.nums.filter(n => pool.includes(n));
    const poolPct = Math.round((inPool.length / draw.nums.length) * 100);
    const outPool = draw.nums.filter(n => !pool.includes(n));
    const odd = draw.nums.filter(n => n%2!==0).length;
    const low = draw.nums.filter(n => n<=25).length;
    const sum = draw.nums.reduce((a,b)=>a+b,0);
    return { draw, inPool, outPool, poolPct, odd, low, sum };
  });

  const avgPct = Math.round(rows.reduce((a,r) => a+r.poolPct, 0) / rows.length);

  el.innerHTML = `
    <div style="font-size:11px;color:#555;margin-bottom:8px;">
      ${mbDraws.length} draws · Avg pool coverage: <strong style="color:${avgPct>=70?'#2E7D32':'#E67E22'}">${avgPct}%</strong>
    </div>
    <div style="overflow-x:auto;">
    <table style="width:100%;border-collapse:collapse;font-size:11px;">
      <thead>
        <tr style="background:#f4f4f2;">
          <th style="padding:6px 8px;text-align:left;color:#888;font-weight:600;">Date</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">Numbers</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">Sum</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">O/E</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">L/H</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">Pool%</th>
          <th style="padding:6px 8px;text-align:center;color:#888;font-weight:600;">★</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r, i) => {
          const color = r.poolPct===100?'#2E7D32':r.poolPct>=80?'#3B6D11':r.poolPct>=60?'#E67E22':'#A32D2D';
          const bg = i%2===0?'#fff':'#fafaf8';
          return `<tr style="background:${bg};border-bottom:1px solid #f0f0ee;">
            <td style="padding:5px 8px;color:#555;white-space:nowrap;">${r.draw.date}</td>
            <td style="padding:5px 8px;text-align:center;">
              ${r.draw.nums.map(n => {
                const hit = r.inPool.includes(n);
                return `<span style="color:${hit?'#0C447C':'#A32D2D'};font-weight:${hit?'700':'400'};">${n}</span>`;
              }).join(' ')}
              <span style="color:#ddd;">+</span>
              <span style="color:#e8922a;">★${r.draw.stars.join('★')}</span>
            </td>
            <td style="padding:5px 8px;text-align:center;color:#555;">${r.sum}</td>
            <td style="padding:5px 8px;text-align:center;color:#555;">${r.odd}+${5-r.odd}</td>
            <td style="padding:5px 8px;text-align:center;color:#555;">${r.low}+${5-r.low}</td>
            <td style="padding:5px 8px;text-align:center;font-weight:700;color:${color};">${r.poolPct}%</td>
            <td style="padding:5px 8px;text-align:center;color:#aaa;font-size:10px;">${r.draw.machine>0?`M${r.draw.machine}/B${r.draw.bal}`:'-'}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
    </div>`;
}

function renderFreqFiltered(field, tier) {
  const sort = document.getElementById('freqSort').value;
  const {freq, maxN, total} = getFreqData(field);
  const avg = field === 'stars' ? (total*2)/12 : (total*5)/50;
  const hotMult = field === 'stars' ? 1.5 : 1.33;
  const coldMult = field === 'stars' ? 0.7 : 0.67;
  const lo = Math.round(avg * coldMult);
  const hi = Math.round(avg * hotMult);

  let nums = Array.from({length: maxN}, (_, i) => i+1);
  if (tier === 'hot') nums = nums.filter(n => freq[n] > hi);
  else if (tier === 'avg') nums = nums.filter(n => freq[n] >= lo && freq[n] <= hi);
  else if (tier === 'cold') nums = nums.filter(n => freq[n] < lo);

  if (sort === 'desc') nums.sort((a,b) => freq[b]-freq[a] || a-b);
  else if (sort === 'asc') nums.sort((a,b) => freq[a]-freq[b] || a-b);

  const maxCount = nums.length > 0 ? Math.max(...nums.map(n => freq[n])) : 1;
  const linePos = maxCount > 0 ? (avg/maxCount*100).toFixed(1) : 0;

  function getColor(n) {
    if (field === 'stars') return freq[n] > hi ? '#C0392B' : freq[n] >= lo ? '#E67E22' : '#bbb';
    return freq[n] > hi ? '#378ADD' : freq[n] >= lo ? '#d4a840' : '#e05555';
  }

  let legend = '';
  if (field === 'stars') {
    legend = `<span><span class="freq-dot" style="background:#C0392B;"></span>🔥 Hot (&gt;${hi}×)</span>
      <span><span class="freq-dot" style="background:#E67E22;"></span>📊 Avg (${lo}–${hi}×)</span>
      <span><span class="freq-dot" style="background:#bbb;"></span>❄️ Cold (&lt;${lo}×)</span>`;
  } else if (tier === 'hot') {
    legend = `<span><span class="freq-dot" style="background:#378ADD;"></span>🔥 Hot nummers (&gt;${hi}×)</span>`;
  } else if (tier === 'avg') {
    legend = `<span><span class="freq-dot" style="background:#d4a840;"></span>📊 Average nummers (${lo}–${hi}×)</span>`;
  } else {
    legend = `<span><span class="freq-dot" style="background:#e05555;"></span>❄️ Cold nummers (&lt;${lo}×)</span>`;
  }

  document.getElementById('freqLegend').innerHTML = legend +
    `<span style="margin-left:12px;color:#bbb;font-size:11px;">${nums.length} nummers · ${total} draws M${currentMachine}/B${currentBal}</span>`;

  if (nums.length === 0) {
    document.getElementById('freqChart').innerHTML = '<div style="color:#bbb;padding:1rem;font-size:12px;">Geen nummers in deze categorie.</div>';
    return;
  }

  document.getElementById('freqChart').innerHTML = nums.map(n => {
    const c = freq[n];
    const pct = maxCount > 0 ? (c/maxCount*100).toFixed(1) : 0;
    const color = getColor(n);
    return `<div class="bar-row">
      <div class="bar-num">${n}</div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
        <div class="bar-avg-line" style="left:${linePos}%;"></div>
      </div>
      <div class="bar-count">${c}×</div>
    </div>`;
  }).join('');
}

function showTab(t) {
  ['rand','result','freq','score'].forEach(p => {
    const pane = document.getElementById('pane-' + p);
    const tab = document.getElementById('tab-' + p);
    if (pane) pane.classList.toggle('active', p === t);
    if (tab) tab.classList.toggle('active', p === t);
  });
  if (t === 'freq') showAnalyseTab(currentAnalyseTab);
  if (t === 'score') renderScoreTable();
}


// Update lastDraw dynamisch vanuit dataset
(function updateLastDrawDisplay() {
  const last = ALL_DRAWS[0];
  if (last) {
    const el = document.getElementById('lastDraw');
    if (el) el.textContent = `${last.date} — ${last.nums.join(' ')} + ${last.stars.join(' ')}`;
  }
})();

// =====================
// INITIALISATIE
// =====================
document.addEventListener('DOMContentLoaded', function() {
  setTimeout(function() {
    updateAll();
    renderMatrix();
    updateSom();
    updateConsec();
    setOverlap(1);
    selectTickets(6);
    const nd = document.getElementById('nextDraw');
    if (nd) nd.textContent = nextDrawDate();
    if (typeof updateProfileDisplay === 'function') updateProfileDisplay();
    if (typeof showAnalyseTab === 'function') showAnalyseTab('hot');
  }, 100);
});
