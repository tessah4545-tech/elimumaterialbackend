// Numeric question generators: every call yields a NEW question with a computed, correct answer.
// Each returns { q, a, marks }. `g` is the grade (7..12) so difficulty rises with the grade.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const fr = (n, d) => { const k = gcd(Math.abs(n), d); return d / k === 1 ? String(n / k) : `${n / k}/${d / k}`; };
const r2 = x => Math.round(x * 100) / 100;
const NAMES = ['Achieng', 'Kamau', 'Wanjiru', 'Otieno', 'Fatuma', 'Kiprop', 'Nyambura', 'Mwangi', 'Zawadi', 'Barasa', 'Atieno', 'Mutua'];
const ITEMS = ['maize', 'sugar', 'rice', 'beans', 'wheat flour', 'cooking oil', 'tomatoes', 'milk'];

const M = {
  fractions: (r) => { const b = r.pick([2, 3, 4, 5, 6, 8]), d = r.pick([3, 4, 5, 6, 9]), a = r.int(1, b - 1), c = r.int(1, d - 1); const n = a * d + c * b, den = b * d; return { q: `Work out ${a}/${b} + ${c}/${d}. Give the answer as a fraction in its simplest form.`, a: `${a}/${b} + ${c}/${d} = ${a * d + c * b}/${b * d} = ${fr(n, den)}`, marks: 3 }; },
  percent: (r) => { const p = r.pick([5, 10, 12, 15, 20, 25, 30, 35, 40, 45, 60, 75]), n = r.pick([200, 240, 360, 400, 480, 520, 800, 1200, 1500, 2400]); return { q: `Calculate ${p}% of KES ${n}.`, a: `${p}/100 x ${n} = KES ${r2(p * n / 100)}`, marks: 2 }; },
  linear: (r, g) => { const x = r.int(2, 12), a = r.int(2, 9), b = r.int(1, 20); const c = a * x + b; return { q: `Solve the equation ${a}x + ${b} = ${c}.`, a: `${a}x = ${c} - ${b} = ${c - b}; x = ${c - b}/${a} = ${x}`, marks: 3 }; },
  rectangle: (r) => { const l = r.int(6, 40), w = r.int(3, l - 1); return { q: `A rectangular plot measures ${l} m by ${w} m. Find (a) its perimeter (b) its area.`, a: `(a) 2(${l} + ${w}) = ${2 * (l + w)} m  (b) ${l} x ${w} = ${l * w} m2`, marks: 4 }; },
  triangle: (r) => { const b = r.int(4, 30), h = r.int(3, 24); return { q: `Find the area of a triangle with base ${b} cm and perpendicular height ${h} cm.`, a: `1/2 x ${b} x ${h} = ${r2(b * h / 2)} cm2`, marks: 2 }; },
  circle: (r) => { const rad = 7 * r.int(1, 6); return { q: `A circle has radius ${rad} cm. Using pi = 22/7, find (a) its circumference (b) its area.`, a: `(a) 2 x 22/7 x ${rad} = ${44 * rad / 7} cm  (b) 22/7 x ${rad} x ${rad} = ${22 * rad * rad / 7} cm2`, marks: 4 }; },
  ratio: (r) => { const a = r.int(1, 5), b = r.int(2, 7), t = (a + b) * r.int(20, 120); const n = r.pick(NAMES); return { q: `${n} shared KES ${t} between two friends in the ratio ${a}:${b}. How much did each friend receive?`, a: `Total parts ${a + b}; one part = ${t}/${a + b} = ${t / (a + b)}; shares: KES ${a * t / (a + b)} and KES ${b * t / (a + b)}`, marks: 3 }; },
  mean: (r) => { const v = Array.from({ length: 5 }, () => r.int(10, 95)); const s = v.reduce((x, y) => x + y, 0); return { q: `Find the mean of these marks: ${v.join(', ')}.`, a: `Sum = ${s}; mean = ${s}/5 = ${r2(s / 5)}`, marks: 2 }; },
  triangleAngles: (r) => { const a = r.int(30, 80), b = r.int(30, 80); return { q: `Two angles of a triangle are ${a} degrees and ${b} degrees. Find the third angle.`, a: `180 - (${a} + ${b}) = ${180 - a - b} degrees`, marks: 2 }; },
  simpleInterest: (r) => { const p = r.pick([5000, 8000, 10000, 12000, 20000, 50000]), rt = r.pick([4, 5, 6, 8, 10, 12]), t = r.int(1, 5); return { q: `Calculate the simple interest earned on KES ${p} invested at ${rt}% per annum for ${t} year${t > 1 ? 's' : ''}.`, a: `I = PRT/100 = ${p} x ${rt} x ${t}/100 = KES ${p * rt * t / 100}`, marks: 2 }; },
  volume: (r) => { const l = r.int(3, 20), w = r.int(2, 12), h = r.int(2, 10); return { q: `A tank is a cuboid ${l} m long, ${w} m wide and ${h} m high. Find its volume.`, a: `${l} x ${w} x ${h} = ${l * w * h} m3`, marks: 2 }; },
  pythagoras: (r) => { const t = r.pick([[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10], [9, 12, 15]]); return { q: `A right-angled triangle has sides ${t[0]} cm and ${t[1]} cm enclosing the right angle. Find the length of the hypotenuse.`, a: `sqrt(${t[0]}^2 + ${t[1]}^2) = sqrt(${t[0] ** 2 + t[1] ** 2}) = ${t[2]} cm`, marks: 3 }; },
  profit: (r) => { const cp = r.pick([400, 500, 800, 1200, 2000, 2500]), pr = r.pick([10, 15, 20, 25, 30]); return { q: `A trader bought goods for KES ${cp} and sold them at a profit of ${pr}%. Find the selling price.`, a: `Profit = ${pr}/100 x ${cp} = ${cp * pr / 100}; SP = ${cp} + ${cp * pr / 100} = KES ${cp + cp * pr / 100}`, marks: 3 }; },
  quadratic: (r) => { const p = r.int(-6, 6) || 2, q = r.int(-7, 7) || -3; const b = -(p + q), c = p * q; const fmt = (k, s) => (k === 0 ? '' : ` ${k > 0 ? '+' : '-'} ${Math.abs(k)}${s}`); return { q: `Solve the quadratic equation x^2${fmt(b, 'x')}${fmt(c, '')} = 0.`, a: `Factorising: (x - ${p})(x - ${q}) = 0, so x = ${p} or x = ${q}`.replace(/- -/g, '+ '), marks: 3 }; },
  gradient: (r) => { const x1 = r.int(0, 5), y1 = r.int(0, 8), dx = r.int(1, 5), m = r.int(-4, 5) || 1; const x2 = x1 + dx, y2 = y1 + m * dx; return { q: `Find the gradient of the line passing through A(${x1}, ${y1}) and B(${x2}, ${y2}).`, a: `(${y2} - ${y1})/(${x2} - ${x1}) = ${y2 - y1}/${dx} = ${m}`, marks: 2 }; },
  ap: (r) => { const a = r.int(2, 9), d = r.int(2, 6), n = r.int(8, 20); return { q: `An arithmetic progression has first term ${a} and common difference ${d}. Find (a) its ${n}th term (b) the sum of the first ${n} terms.`, a: `(a) T${n} = ${a} + (${n}-1) x ${d} = ${a + (n - 1) * d}  (b) S${n} = ${n}/2 [2 x ${a} + (${n}-1) x ${d}] = ${n * (2 * a + (n - 1) * d) / 2}`, marks: 4 }; },
  indices: (r) => { const b = r.pick([2, 3, 5]), x = r.int(3, 7); return { q: `Solve for x: ${b}^x = ${b ** x}.`, a: `Since ${b}^${x} = ${b ** x}, x = ${x}`, marks: 2 }; },
  compound: (r) => { const p = r.pick([10000, 20000, 50000]), rt = r.pick([5, 10]), n = 2; const A = p * (1 + rt / 100) ** n; return { q: `KES ${p} is invested at ${rt}% per annum compound interest. Find the amount after ${n} years.`, a: `A = ${p}(1 + ${rt}/100)^${n} = KES ${r2(A)}`, marks: 3 }; },
  trig: (r) => { const t = r.pick([[3, 4, 5], [5, 12, 13], [8, 15, 17]]); return { q: `In a right-angled triangle the opposite side is ${t[0]} cm, the adjacent side is ${t[1]} cm and the hypotenuse is ${t[2]} cm. Write down sin, cos and tan of the angle.`, a: `sin = ${t[0]}/${t[2]}; cos = ${t[1]}/${t[2]}; tan = ${t[0]}/${t[1]}`, marks: 3 }; },
  derivative: (r) => { const a = r.int(2, 9), n = r.int(2, 6); return { q: `Differentiate y = ${a}x^${n} with respect to x, and find the gradient at x = 2.`, a: `dy/dx = ${a * n}x^${n - 1}; at x = 2: ${a * n} x ${2 ** (n - 1)} = ${a * n * 2 ** (n - 1)}`, marks: 3 }; },
  // science
  speed: (r) => { const t = r.int(2, 8), v = r.pick([12, 15, 20, 25, 30, 40, 60]); return { q: `A matatu covers ${v * t} km in ${t} hours at a steady speed. Calculate its speed in km/h.`, a: `Speed = distance/time = ${v * t}/${t} = ${v} km/h`, marks: 2 }; },
  density: (r) => { const v = r.pick([10, 20, 25, 50, 100]), d = r.pick([0.8, 1.0, 2.5, 7.8, 11.3]); return { q: `A substance has a mass of ${r2(d * v)} g and a volume of ${v} cm3. Calculate its density.`, a: `Density = mass/volume = ${r2(d * v)}/${v} = ${d} g/cm3`, marks: 2 }; },
  pressure: (r) => { const A = r.pick([0.5, 2, 4, 5]), F = A * r.pick([100, 200, 500, 800]); return { q: `A force of ${F} N acts on an area of ${A} m2. Calculate the pressure.`, a: `P = F/A = ${F}/${A} = ${F / A} N/m2 (Pa)`, marks: 2 }; },
  work: (r) => { const F = r.pick([20, 50, 80, 120, 250]), d = r.int(2, 15); return { q: `A force of ${F} N moves a load ${d} m in the direction of the force. Calculate the work done.`, a: `W = F x d = ${F} x ${d} = ${F * d} J`, marks: 2 }; },
  ohm: (r) => { const I = r.pick([0.5, 1, 2, 3, 4]), R = r.pick([4, 6, 10, 12, 20]); return { q: `A current of ${I} A flows through a resistor of ${R} ohms. Find the potential difference across it.`, a: `V = IR = ${I} x ${R} = ${I * R} V`, marks: 2 }; },
  power: (r) => { const W = r.pick([600, 1200, 3000, 4500]), t = r.pick([20, 30, 60, 120]); return { q: `A machine does ${W * t} J of work in ${t} s. Calculate its power.`, a: `P = W/t = ${W * t}/${t} = ${W} W`, marks: 2 }; },
  formulaMass: (r) => { const A = { H: 1, C: 12, N: 14, O: 16, Na: 23, Mg: 24, S: 32, Cl: 35.5, Ca: 40 }; const c = r.pick([['H2O', { H: 2, O: 1 }], ['CO2', { C: 1, O: 2 }], ['NaCl', { Na: 1, Cl: 1 }], ['CaCO3', { Ca: 1, C: 1, O: 3 }], ['H2SO4', { H: 2, S: 1, O: 4 }], ['MgO', { Mg: 1, O: 1 }], ['NH3', { N: 1, H: 3 }]]); const m = Object.entries(c[1]).reduce((s, [e, n]) => s + A[e] * n, 0); return { q: `Calculate the relative formula mass of ${c[0]}. (H = 1, C = 12, N = 14, O = 16, Na = 23, Mg = 24, S = 32, Cl = 35.5, Ca = 40)`, a: `${Object.entries(c[1]).map(([e, n]) => `${n} x ${A[e]}`).join(' + ')} = ${m}`, marks: 3 }; },
  moles: (r) => { const Mr = r.pick([18, 44, 58.5, 100, 98]), n = r.pick([0.5, 1, 2, 3]); return { q: `Calculate the number of moles in ${r2(Mr * n)} g of a substance whose relative formula mass is ${Mr}.`, a: `moles = mass/Mr = ${r2(Mr * n)}/${Mr} = ${n} mol`, marks: 2 }; },
  magnification: (r) => { const a = r.pick([0.02, 0.05, 0.1, 0.5]), m = r.pick([40, 100, 200, 400]); return { q: `A cell has an actual length of ${a} mm. Its drawing is ${r2(a * m)} mm long. Calculate the magnification.`, a: `Magnification = image/actual = ${r2(a * m)}/${a} = x${m}`, marks: 2 }; },
  // business / agriculture / ICT / geography
  discount: (r) => { const p = r.pick([1000, 1500, 2400, 3600, 5000]), d = r.pick([5, 10, 15, 20, 25]); return { q: `A shop offers ${d}% discount on a radio marked KES ${p}. Find the price after discount.`, a: `Discount = ${d}/100 x ${p} = ${p * d / 100}; price = KES ${p - p * d / 100}`, marks: 3 }; },
  grossProfit: (r) => { const s = r.pick([120000, 250000, 480000]), c = Math.round(s * r.pick([0.55, 0.6, 0.65, 0.7])); return { q: `A business had sales of KES ${s} and cost of sales of KES ${c}. Calculate the gross profit and the gross profit margin (%).`, a: `Gross profit = ${s} - ${c} = KES ${s - c}; margin = ${s - c}/${s} x 100 = ${r2((s - c) / s * 100)}%`, marks: 4 }; },
  plantsPerAcre: (r) => { const sr = r.pick([0.75, 0.9, 1.0]), sp = r.pick([0.25, 0.3, 0.5]); return { q: `Maize is planted with ${sr} m between rows and ${sp} m between plants. One acre is about 4,047 m2. Estimate the number of plants in one acre (one seed per hole).`, a: `Area per plant = ${sr} x ${sp} = ${r2(sr * sp)} m2; plants = 4047/${r2(sr * sp)} = about ${Math.floor(4047 / (sr * sp))}`, marks: 3 }; },
  germination: (r) => { const n = r.pick([100, 200, 250, 400]), p = r.pick([80, 85, 90, 92, 95]); return { q: `Out of ${n} seeds planted, ${n * p / 100} germinated. Calculate the percentage germination.`, a: `${n * p / 100}/${n} x 100 = ${p}%`, marks: 2 }; },
  binaryToDec: (r) => { const n = r.int(9, 62); return { q: `Convert the binary number ${n.toString(2)} to decimal.`, a: `${n.toString(2)} (base 2) = ${n} (base 10)`, marks: 2 }; },
  decToBinary: (r) => { const n = r.int(10, 120); return { q: `Convert the decimal number ${n} to binary.`, a: `${n} (base 10) = ${n.toString(2)} (base 2)`, marks: 2 }; },
  mapScale: (r) => { const s = r.pick([50000, 100000, 250000]), cm = r.int(2, 12); return { q: `On a map of scale 1:${s}, two towns are ${cm} cm apart. Find the actual distance in kilometres.`, a: `${cm} x ${s} = ${cm * s} cm = ${cm * s / 100000} km`, marks: 3 }; },
  localTime: (r) => { const d = r.pick([15, 30, 45, 60]), h = r.int(6, 14); return { q: `Two places differ in longitude by ${d} degrees. When it is ${h}:00 at the eastern place, what is the time at the western place? (The earth turns 15 degrees every hour.)`, a: `Time difference = ${d}/15 = ${d / 15} hour(s); western time = ${h - d / 15}:00`, marks: 3 }; },
  popDensity: (r) => { const a = r.pick([120, 250, 400, 800]), d = r.pick([40, 75, 120, 300]); return { q: `A county has a population of ${a * d} people and an area of ${a} square kilometres. Calculate its population density.`, a: `${a * d}/${a} = ${d} people per sq km`, marks: 2 }; },
  costArea: (r) => { const l = r.int(3, 12), w = r.int(2, 9), c = r.pick([150, 200, 350, 500]); return { q: `A rectangular wall ${l} m by ${w} m is to be painted at KES ${c} per square metre. Find the total cost.`, a: `Area = ${l} x ${w} = ${l * w} m2; cost = ${l * w} x ${c} = KES ${l * w * c}`, marks: 3 }; },
  budget: (r) => { const inc = r.pick([12000, 18000, 25000]), parts = [r.int(30, 40), r.int(15, 25)]; const rest = 100 - parts[0] - parts[1]; return { q: `A family earns KES ${inc} a month. They spend ${parts[0]}% on food and ${parts[1]}% on rent. Find the amount left for other needs.`, a: `Spent ${parts[0] + parts[1]}%; left ${rest}% of ${inc} = KES ${inc * rest / 100}`, marks: 3 }; }
};

// which generators each subject may use, with the first grade each is suitable for
const SUBJECT_GEN = {
  'Mathematics': [['fractions', 7], ['percent', 7], ['linear', 7], ['rectangle', 7], ['triangle', 7], ['circle', 7], ['ratio', 7], ['mean', 7], ['triangleAngles', 7], ['simpleInterest', 8], ['volume', 8], ['pythagoras', 8], ['profit', 8], ['quadratic', 10], ['gradient', 10], ['ap', 10], ['indices', 11], ['compound', 11], ['trig', 11], ['derivative', 12]],
  'Integrated Science': [['speed', 7], ['density', 8], ['pressure', 8], ['work', 9], ['percent', 7], ['mean', 7]],
  'Physics': [['speed', 10], ['density', 10], ['pressure', 10], ['work', 10], ['ohm', 10], ['power', 11]],
  'Chemistry': [['formulaMass', 10], ['moles', 11], ['percent', 10], ['density', 10]],
  'Biology': [['magnification', 10], ['percent', 10], ['mean', 10]],
  'Business Studies': [['profit', 10], ['discount', 10], ['simpleInterest', 10], ['grossProfit', 11], ['percent', 10]],
  'Agriculture': [['plantsPerAcre', 10], ['germination', 10], ['percent', 10], ['rectangle', 10]],
  'Agriculture and Nutrition': [['germination', 7], ['plantsPerAcre', 8], ['percent', 7], ['rectangle', 7]],
  'Computer Studies': [['binaryToDec', 10], ['decToBinary', 10]],
  'Geography': [['mapScale', 10], ['localTime', 10], ['popDensity', 10]],
  'Social Studies': [['popDensity', 7], ['mapScale', 8], ['percent', 7]],
  'Pre-Technical Studies': [['rectangle', 7], ['costArea', 7], ['volume', 8], ['budget', 7]],
  'Creative Arts and Sports': [['mean', 7]]
};

function generatorsFor(subject, grade) {
  return (SUBJECT_GEN[subject] || []).filter(([, g]) => grade >= g).map(([k]) => k);
}
function generate(subject, grade, rng) {
  const keys = generatorsFor(subject, grade);
  if (!keys.length) return null;
  return M[rng.pick(keys)](rng, grade);
}
module.exports = { generate, generatorsFor, NAMES, ITEMS };
