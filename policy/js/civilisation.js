import { get, getWithOverride, setOverride } from './data.js';
import { el, clear, card, table, fmt, fmtNOK, formulaBox, chartCanvas } from './ui.js';
import { coefficients } from './municipal.js';
import { horizon, ageingPresets, rowsFor } from './longrun.js';

const state = {
  year: null,
  variant: 'A',
  pensionLevelG: 3,
  productivity: 0,
  ageing: 1,
  foodCard: true
};

const AGE_COLOURS = ['#4c8bf5', '#7d8b9d', '#3fb950', '#e8b04b', '#f85149'];

function ageStrip(bins) {
  const NS = 'http://www.w3.org/2000/svg';
  const w = 600;
  const h = 26;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(h));
  let x = 0;
  bins.forEach((b, i) => {
    const rect = document.createElementNS(NS, 'rect');
    const bw = b.share * w;
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', '0');
    rect.setAttribute('width', String(bw));
    rect.setAttribute('height', String(h));
    rect.setAttribute('fill', AGE_COLOURS[Math.min(i, AGE_COLOURS.length - 1)]);
    const title = document.createElementNS(NS, 'title');
    title.textContent = `${b.from}–${b.to >= 200 ? '+' : b.to} years: ${fmt(100 * b.share, 1)} %`;
    rect.append(title);
    svg.append(rect);
    x += bw;
  });
  return svg;
}

function years(x) {
  return x == null ? '—' : x.toFixed(1) + ' years';
}

function share(n, total, digits = 1) {
  return fmt(total > 0 ? 100 * n / total : 0, digits) + ' %';
}

export function render(main) {
  clear(main);
  const h = horizon();
  if (state.year == null) state.year = h.from;
  state.pensionLevelG = getWithOverride('pensionLevelG');

  main.append(
    el('h2', { text: 'Mondiala over a generation — 2025 to 2060' }),
    el('p', { class: 'desc', text: 'The country as a system that runs: every year between here and 2060 the whole model is recomputed — the population and its age structure from the register’s projections, the pension queue, the food card, the child benefit, the student stipend, the municipal grants, the tax plan, and the budget with the land value tax as its valve. Nothing is fixed in advance: the exit age and the land tax are whatever the rules make them, year by year. Drag the year, or press run and watch the century.' }),
    formulaBox('P = max(1 % × N, V/1.5 − U) · pension = P × level × G · gap = expenditure − income · LVT rate = gap / land value base')
  );

  const controls = card();
  const summary = card();
  const rulesCard = card();
  let charts = {};
  const chartGrid = el('div', { class: 'grid' });
  for (const [id, title] of [
    ['pop-chart', 'People — the age groups, and how many the economy carries'],
    ['exit-chart', 'The exit age — where the queue puts retirement'],
    ['money-chart', 'Income and expenditure'],
    ['valve-chart', 'The land value tax valve'],
    ['plan-chart', 'Income tax revenue under the three plans']
  ]) {
    chartGrid.append(card(el('h3', { text: title }), el('div', { class: 'chartbox', id })));
  }
  const decades = card();
  const assumptions = card();

  const yearInput = el('input', {
    type: 'range', min: String(h.from), max: String(h.to), step: '1', value: String(state.year)
  });
  const yearLabel = el('b', { text: String(state.year) });
  yearInput.addEventListener('input', () => {
    state.year = Number(yearInput.value);
    draw();
  });

  let timer = null;
  const playBtn = el('button', { text: 'Run the years ▶' });
  playBtn.addEventListener('click', () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
      playBtn.textContent = 'Run the years ▶';
      return;
    }
    if (state.year >= h.to) state.year = h.from;
    playBtn.textContent = 'Pause ❚❚';
    timer = setInterval(() => {
      if (state.year >= h.to) {
        clearInterval(timer);
        timer = null;
        playBtn.textContent = 'Run the years ▶';
        return;
      }
      state.year += 1;
      draw();
    }, 260);
  });

  const variantSel = el('select', {
    onchange: e => { state.variant = e.target.value; draw(); }
  }, ...['A', 'B', 'C'].map(v => el('option', { value: v, text: 'Plan ' + v })));
  variantSel.value = state.variant;

  const pensionInput = el('input', {
    type: 'number', min: '1', max: '5', step: '0.5', value: String(state.pensionLevelG)
  });
  pensionInput.addEventListener('input', () => {
    const v = Number(pensionInput.value) || 3;
    state.pensionLevelG = v;
    setOverride('pensionLevelG', v);
    draw();
  });

  const foodCheck = el('input', { type: 'checkbox' });
  foodCheck.checked = state.foodCard;
  foodCheck.addEventListener('change', () => { state.foodCard = foodCheck.checked; draw(); });

  const productivitySel = el('select', {
    onchange: e => { state.productivity = Number(e.target.value); draw(); }
  }, ...get('longRun.productivityGrowthOptions').map(p => el('option', {
    value: String(p), text: fmt(100 * p, 1) + ' % real growth per year'
  })));
  productivitySel.value = String(state.productivity);

  const municipalInput = el('input', {
    type: 'number', min: '0', max: '3', step: '0.1', value: String(coefficients().a)
  });
  municipalInput.addEventListener('input', () => {
    coefficients().a = Number(municipalInput.value) || 0;
    draw();
  });

  const ageingSel = el('select', {
    onchange: e => { state.ageing = Number(e.target.value); draw(); }
  }, ...ageingPresets().map((p, i) => el('option', { value: String(i), text: p.name })));
  ageingSel.value = String(state.ageing);
  const ageingNote = el('p', { class: 'desc' });

  controls.append(
    el('label', { text: 'Year' }), yearLabel, yearInput, playBtn,
    el('label', { text: 'Tax plan' }), variantSel,
    el('label', { text: 'Pension level (G/year)' }), pensionInput,
    el('label', null, foodCheck, ' Food card'),
    el('label', { text: 'Real growth' }), productivitySel,
    el('label', { text: 'Municipal weighting a' }), municipalInput,
    el('label', { text: 'Demography' }), ageingSel,
    ageingNote
  );

  main.append(controls, summary,
    el('p', { class: 'desc', text: 'The dashed gold line on every chart is the year you have selected. All money is in today’s kroner.' }),
    chartGrid, rulesCard, decades, assumptions);

  ageingNote.textContent = ageingPresets()[state.ageing].basis + ' — ' +
    get('longRun.productivityGrowthNote');

  function draw() {
    const rows = rowsFor(state);
    const row = rows.find(r => r.year === state.year) || rows[0];
    yearInput.value = String(state.year);
    yearLabel.textContent = String(state.year);
    drawSummary(row);
    drawCharts(rows);
    drawRules(row);
    drawDecades(rows);
  }

  function drawSummary(row) {
    clear(summary);
    summary.append(
      el('h3', { text: 'The country in ' + row.year }),
      ageStrip(row.bins),
      el('p', { class: 'desc', text: 'Who lives here — the age structure the rules are working on: blue children (0–17), grey young (18–24), green the workforce (25–66), gold the young retired (67–79), red the oldest (80+). Drag the year and watch the red end grow.' }),
      table(['Quantity', 'Value', 'How it is made'], [
        ['Population', fmt(row.population), 'the register’s projection totals, interpolated between years'],
        ['Children and young (0–24) U', fmt(row.dependedOn), row.children.toFixed(0) + ' children (0–17) + ' + row.young.toFixed(0) + ' young (18–24)'],
        ['Workforce (25–66) V', fmt(row.workforce), 'the register’s age distribution, tilted by the demography lever'],
        ['Pensioners (67+)', fmt(row.elderly) + ' (' + share(row.elderly, row.population) + ' of the population)', 'the people actually over the line'],
        ['Pensioners the economy carries P', fmt(row.carried) + ' (' + share(row.carried, row.population) + ')', 'P = max(1 % × N, V/1.5 − U)'],
        ['Exit age — virtual', el('span', { class: 'ok', text: years(row.exitVirtual) }), 'the adjusted age of person no. P, occupied years weighted by l_j′'],
        ['Exit age — actual', years(row.exitActual), 'the same person counted without the occupation weighting'],
        ['Pension bill', fmtNOK(row.pension), 'P × ' + fmt(state.pensionLevelG, 1) + ' G'],
        ['Food card', state.foodCard ? fmtNOK(row.foodCard) : 'off', state.foodCard ? fmtNOK(row.foodCard / row.population) + ' per resident' : 'switched off in this run'],
        ['Child benefit (barnetrygd)', fmtNOK(row.barnetrygd), 'children 0–17 × 1 G'],
        ['Student stipend', fmtNOK(row.stipend), 'students × 1 G — the student count follows the 18–24 cohort'],
        ['Municipal grants', fmtNOK(row.municipal), 'the satsmodell over this year’s units; weighting a is on the bar, the rest on the municipal page'],
        ['GDP', fmtNOK(row.gdp), 'population × real GDP per resident × the growth lever'],
        ['GDP per resident', fmtNOK(row.gdp / row.population), 'in today’s kroner'],
        ['Income tax (plan ' + state.variant + ')', fmtNOK(row.incomeTax), 'the decile means and the persons per decile, scaled to this year'],
        ['All income', fmtNOK(row.incomeNOK), 'the oil fund stays put in real terms; employer, corporate and sin taxes follow the economy'],
        ['All expenditure', fmtNOK(row.expenditureNOK), 'every post in the programme, computed for this year'],
        ['Land value tax — valve rate', el('b', { text: fmt(100 * row.valve.rate, 2) + ' % of the land value base' }), 'whatever closes the gap; never a share of the budget or of GDP'],
        ['Land value tax — share of the budget', fmt(100 * row.valve.budgetShare, 1) + ' %', 'how much of the budget the land pays for'],
        ['Land value tax per resident', fmtNOK(row.valve.amount / row.population), 'the land tax bill per head'],
        ['Budget balance', el('span', { class: 'ok', text: '✓ balances (invariant)' }), 'expenditure = income + valve, in every single year'],
        ['Deficit against the 3 % cap', el('span', { class: 'ok', text: '0 % of GDP' }), 'Mondiala never borrows: the valve does the work, so the cap holds structurally']
      ], [1])
    );
  }

  function yearLine() {
    return {
      id: 'yearLine',
      afterDatasetsDraw(chart) {
        const i = chart.data.labels.indexOf(state.year);
        if (i < 0) return;
        const x = chart.scales.x.getPixelForValue(i);
        const area = chart.chartArea;
        const c = chart.ctx;
        c.save();
        c.strokeStyle = '#e8b04b';
        c.lineWidth = 1;
        c.setLineDash([4, 4]);
        c.beginPath();
        c.moveTo(x, area.top);
        c.lineTo(x, area.bottom);
        c.stroke();
        c.restore();
      }
    };
  }

  function drawCharts(rows) {
    const labels = rows.map(r => r.year);
    for (const id of Object.keys(charts)) {
      charts[id]?.destroy();
      charts[id] = null;
    }
    const bn = v => v / 1e9;
    const baseOpts = (yTitle) => ({
      responsive: true,
      plugins: { legend: { labels: { boxWidth: 10, font: { size: 10 } } } },
      scales: {
        x: { title: { display: true, text: 'Year' } },
        y: { title: { display: true, text: yTitle } }
      }
    });
    charts.pop = new Chart(chartCanvas('pop-chart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Children 0–17', data: rows.map(r => r.children), borderColor: '#4c8bf5', tension: 0.2, pointRadius: 0 },
          { label: 'Young 18–24', data: rows.map(r => r.young), borderColor: '#7d8b9d', tension: 0.2, pointRadius: 0 },
          { label: 'Workforce 25–66', data: rows.map(r => r.workforce), borderColor: '#3fb950', tension: 0.2, pointRadius: 0 },
          { label: 'Pensioners 67+', data: rows.map(r => r.elderly), borderColor: '#f85149', tension: 0.2, pointRadius: 0 },
          { label: 'Carried by the queue P', data: rows.map(r => r.carried), borderColor: '#e8b04b', borderDash: [5, 4], tension: 0.2, pointRadius: 0 }
        ]
      },
      plugins: [yearLine()],
      options: baseOpts('People')
    });
    charts.exit = new Chart(chartCanvas('exit-chart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Exit age (virtual)', data: rows.map(r => r.exitVirtual), borderColor: '#e8b04b', tension: 0.2, pointRadius: 0 },
          { label: 'Exit age (actual)', data: rows.map(r => r.exitActual), borderColor: '#7d8b9d', borderDash: [4, 4], tension: 0.2, pointRadius: 0 }
        ]
      },
      plugins: [yearLine()],
      options: { ...baseOpts('Years'), scales: { ...baseOpts().scales, y: { title: { display: true, text: 'Years' }, suggestedMin: 60, suggestedMax: 95 } } }
    });
    charts.money = new Chart(chartCanvas('money-chart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Income', data: rows.map(r => bn(r.incomeNOK)), borderColor: '#3fb950', tension: 0.2, pointRadius: 0 },
          { label: 'Expenditure', data: rows.map(r => bn(r.expenditureNOK)), borderColor: '#4c8bf5', tension: 0.2, pointRadius: 0 },
          { label: 'Land value tax', data: rows.map(r => bn(r.valve.amount)), borderColor: '#e8b04b', borderDash: [5, 4], tension: 0.2, pointRadius: 0 }
        ]
      },
      plugins: [yearLine()],
      options: baseOpts('bn NOK, today’s kroner')
    });
    charts.valve = new Chart(chartCanvas('valve-chart'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Valve rate (% of the land value base)', data: rows.map(r => 100 * r.valve.rate), borderColor: '#e8b04b', tension: 0.2, pointRadius: 0 },
          { label: 'Land tax share of the budget (%)', data: rows.map(r => 100 * r.valve.budgetShare), borderColor: '#3fb950', tension: 0.2, pointRadius: 0 }
        ]
      },
      plugins: [yearLine()],
      options: baseOpts('%')
    });
    charts.plan = new Chart(chartCanvas('plan-chart'), {
      type: 'line',
      data: {
        labels,
        datasets: ['A', 'B', 'C'].map((v, i) => ({
          label: 'Plan ' + v,
          data: rows.map(r => bn(r.revenueByPlan[v])),
          borderColor: ['#e8b04b', '#3fb950', '#4c8bf5'][i],
          borderWidth: state.variant === v ? 3 : 1,
          tension: 0.2,
          pointRadius: 0
        }))
      },
      plugins: [yearLine()],
      options: baseOpts('bn NOK')
    });
  }

  function drawRules(row) {
    clear(rulesCard);
    rulesCard.append(
      el('h3', { text: 'The rules of Mondiala, resolved in ' + row.year }),
      el('p', { class: 'desc', text: 'The programme is a set of rules, not a budget. Here is what each rule produces in this year — change a lever above and watch the same rules resolve differently.' }),
      table(['Rule', 'What it says', 'What it gives in ' + row.year], [
        ['The pension queue', 'P = max(1 % × N, V/1.5 − U)', fmt(row.carried) + ' carried, exit at ' + years(row.exitVirtual)],
        ['Occupational queue credit', 'l_j′ = max(1, L_ref/L_j), upward only', 'hard occupations reach the line earlier: virtual exit ' + years(row.exitVirtual) + ' vs actual ' + years(row.exitActual)],
        ['Pension level', fmt(state.pensionLevelG, 1) + ' G per year', fmtNOK(row.pension)],
        ['The food card', 'every resident, the SIFO grocery rate, flat', state.foodCard ? fmtNOK(row.foodCard) + ' (' + fmtNOK(get('sifo.grocerySingleAdultMonthly') * 12) + ' per head)' : 'switched off'],
        ['Child benefit', '1 G per child (0–17), universal', fmtNOK(row.barnetrygd) + ' for ' + fmt(row.children) + ' children'],
        ['Student stipend', '1 G per student-year', fmtNOK(row.stipend) + ' for ' + fmt(row.students) + ' students'],
        ['Municipal grants', 'T_k = G · (a·I + b·A + c·B + d·E_barn + e·E_ung + f·E_vgs + g·S + h·P + i·W)', fmtNOK(row.municipal) + ' (' + fmtNOK(row.municipal / row.population) + ' per resident)'],
        ['The tax base', 'general capitalised income minus the interest deduction', 'plan ' + state.variant + ' raises ' + fmtNOK(row.incomeTax)],
        ['The land value tax', 'the balance valve: rate = gap / land value base', fmt(100 * row.valve.rate, 2) + ' % of the base, ' + fmt(100 * row.valve.budgetShare, 1) + ' % of the budget'],
        ['The balanced budget', 'never borrowed, never unbalanced', el('span', { class: 'ok', text: '✓ ' + fmtNOK(row.expenditureNOK) + ' = ' + fmtNOK(row.incomeNOK) + ' + ' + fmtNOK(row.valve.amount) })]
      ])
    );
  }

  function drawDecades(rows) {
    clear(decades);
    const wanted = [2025, 2030, 2040, 2050, 2060];
    const pick = rows.filter(r => wanted.includes(r.year));
    decades.append(
      el('h3', { text: 'The century at a glance' }),
      el('p', { class: 'desc', text: 'The same rules, read at ten-year intervals. This is the utopia tested against its own demography: does it still hold when the population is older?' }),
      table(['Year', 'Population', 'Exit age', 'Carried pensioners', 'Pension per resident', 'Income tax per resident', 'Land tax per resident', 'Land tax share of the budget'],
        pick.map(r => [
          String(r.year),
          fmt(r.population),
          years(r.exitVirtual),
          fmt(r.carried) + ' (' + share(r.carried, r.population) + ')',
          fmtNOK(r.pension / r.population),
          fmtNOK(r.incomeTax / r.population),
          fmtNOK(r.valve.amount / r.population),
          fmt(100 * r.valve.budgetShare, 1) + ' %'
        ]), [1, 2, 3, 4, 5, 6, 7])
    );
  }

  assumptions.append(
    el('h3', { text: 'What this page assumes — and what it takes from the register' }),
    el('p', { class: 'desc', text: 'Taken from the data layer, not from this page: the population projection totals (interpolated year by year), the age distribution, G, the SIFO rate, the pension and benefit levels in G, the GDP and GNI levels, the land value base, the decile means and the municipal coefficients. Recomputed by the rules, not assumed: the queue, the exit age, the tax revenue, the grants, the valve rate.' }),
    el('p', { class: 'desc', text: 'Visible assumptions you can move: the demography lever (how the 80+ share develops — its default follows SSB’s published main alternative, marked approximate in the register until the age breakdown of the projection tables is wired in at the data pass) and the real growth lever (0 % by default: every figure is in today’s kroner).' }),
    el('p', { class: 'desc', text: 'Municipal grants carry the whole commune side of the budget and are the largest single post, so the land tax number depends heavily on the political weighting a — it is a political parameter, not data. The rest of the coefficients a–i live on the municipal page and are shared with this one.' }),
    el('p', { class: 'desc', text: 'The scaling rules, so nothing is hidden: the oil fund withdrawal stays fixed in real kroner — the fund is not growing if nothing is deposited; the employer contribution, the corporate tax and the sin tax follow the economy; the land value base follows real income per head, because the land itself does not grow; and the age tilt takes the growing 80+ share proportionally from the other brackets, so their internal mix is preserved.' })
  );

  draw();
}
