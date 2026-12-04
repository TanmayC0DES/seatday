const movies = [
  { id: 'beyond', title: 'Beyond the Blue', lang: 'English', genre: 'Sci-fi · Adventure', rating: 'UA 13+', duration: '2h 14m', art: 'BEYOND<br>THE BLUE', tag: 'SEATDAY PICK', cls: 'art1', sub: 'A JOURNEY BEYOND THE STARS', moods: ['Escape', 'Big-screen'], access: { captions: true, audioDescription: true, isl: false } },
  { id: 'after', title: 'After the Light', lang: 'Hindi', genre: 'Drama · Romance', rating: 'UA 16+', duration: '2h 06m', art: 'AFTER<br>THE LIGHT', tag: 'NEW RELEASE', cls: 'art2', sub: 'EVERY ENDING HAS A MORNING', moods: ['Feel-good', 'Escape'], access: { captions: true, audioDescription: false, isl: true } },
  { id: 'signal', title: 'Midnight Signal', lang: 'English', genre: 'Mystery · Thriller', rating: 'UA 16+', duration: '1h 58m', art: 'MIDNIGHT<br>SIGNAL', tag: 'IMAX AVAILABLE', cls: 'art3', sub: 'SOMEONE IS STILL LISTENING', moods: ['Twist', 'Big-screen'], access: { captions: true, audioDescription: true, isl: false } },
  { id: 'gold', title: 'The Golden Hour', lang: 'Kannada', genre: 'Comedy · Family', rating: 'U', duration: '2h 21m', art: 'THE GOLDEN<br>HOUR', tag: 'FAMILY FAVOURITE', cls: 'art4', sub: 'THE BEST DAYS ARE SHARED', moods: ['Feel-good'], access: { captions: true, audioDescription: false, isl: false } },
  { id: 'orbit', title: 'Orbit 9', lang: 'Tamil', genre: 'Action · Sci-fi', rating: 'UA 13+', duration: '2h 02m', art: 'ORBIT 9', tag: '4DX AVAILABLE', cls: 'art5', sub: 'ONE LAST SHOT AT HOME', moods: ['Escape', 'Big-screen'], access: { captions: false, audioDescription: true, isl: false } }
];
const cinemas = [
  { name: 'PVR: Orion Mall', area: 'Rajajinagar · 4.2 km', format: 'IMAX · 4DX · Recliners', times: ['10:15 AM', '12:40 PM', '3:20 PM', '6:10 PM', '9:35 PM'], access: { captions: true, audioDescription: true, isl: false } },
  { name: 'INOX: Garuda Mall', area: 'Magrath Road · 2.8 km', format: 'Insignia · Dolby Atmos', times: ['11:05 AM', '1:45 PM', '4:30 PM', '7:15 PM', '10:05 PM'], access: { captions: true, audioDescription: false, isl: true } },
  { name: 'Cinépolis: Nexus Shantiniketan', area: 'Whitefield · 8.6 km', format: 'VIP · 3D · Dolby Atmos', times: ['10:50 AM', '2:05 PM', '5:15 PM', '8:40 PM'], access: { captions: false, audioDescription: false, isl: false } }
];
const dates = [['TODAY', '03 Dec', 'Thu, 03 Dec'], ['FRI', '04 Dec', 'Fri, 04 Dec'], ['SAT', '05 Dec', 'Sat, 05 Dec'], ['SUN', '06 Dec', 'Sun, 06 Dec'], ['MON', '07 Dec', 'Mon, 07 Dec']];
const accessOptions = [['captions', 'Closed captions', 'CC'], ['audioDescription', 'Audio description', 'AD'], ['isl', 'Indian Sign Language', 'ISL']];
const rows = ['A', 'B', 'C', 'D', 'E', 'F'];
const initialTaken = new Set(['A2', 'A3', 'A9', 'B6', 'B7', 'C1', 'C2', 'C10', 'D5', 'D6', 'D7', 'E3', 'E10', 'F1', 'F11']);
const STORAGE_KEY = 'seatday-bookings-v1';
const state = { lang: 'All', mood: 'All', query: '', savedOnly: false, sort: 'recommended', accessFilters: [], finishBy: 'any', movie: movies[0], date: 0, show: null, seats: [], groupSize: 2, focusSeat: 'A1', snacks: false, groupPoll: null };
const SAVED_KEY = 'seatday-saved-movies-v1';
const ALERT_KEY = 'seatday-release-alerts-v1';
const AUTH_TOKEN_KEY = 'seatday-auth-token-v1';
const API_BASE = (window.SEATDAY_API_URL || '').replace(/\/$/, '');
const apiUrl = path => `${API_BASE}${path}`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
let authToken = '';
try { authToken = localStorage.getItem(AUTH_TOKEN_KEY) || ''; } catch {}
const apiHeaders = () => authToken ? { Authorization: `Bearer ${authToken}` } : {};
const grid = document.querySelector('#grid');
const backdrop = document.querySelector('#backdrop');
const content = document.querySelector('#content');
const toastNode = document.querySelector('#toast');
let toastTimer;
let tourTimer = null;
let tourIndex = 0;
let tourPlaying = false;
let memoryBookings = [];
let serverMode = false;
let serverBookings = null;
let authUser = null;
let liveTaken = new Map();
let liveRefreshTimer = null;
let savedMovieIds = readList(SAVED_KEY);
let releaseAlerts = readList(ALERT_KEY);

function readList(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
  catch { return []; }
}
function writeList(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { toast('Your browser could not save this on this device.'); }
}
function updateSavedCount() {
  document.querySelector('#savedCount').textContent = String(savedMovieIds.length);
  document.querySelector('#savedOnly').classList.toggle('show', state.savedOnly);
}
function toggleSaved(movieId) {
  savedMovieIds = savedMovieIds.includes(movieId) ? savedMovieIds.filter(id => id !== movieId) : [...savedMovieIds, movieId];
  writeList(SAVED_KEY, savedMovieIds);
  updateSavedCount();
  renderMovies();
}

function toast(message) {
  toastNode.textContent = message;
  toastNode.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastNode.classList.remove('show'), 2600);
}
const tourScenes = [
  { title: 'Find a film the group likes.', description: 'Browse by mood and language, or pass one phone around for a private group vote.', art: '<div class="tour-posters"><span class="tour-poster art1">BEYOND<br>THE BLUE</span><span class="tour-poster art2">AFTER<br>THE LIGHT</span><span class="tour-poster art3">MIDNIGHT<br>SIGNAL</span></div>' },
  { title: 'Check access and a time that fits.', description: 'See sample CC, AD and ISL information, combine access needs, then filter by when the film ends.', art: '<div class="tour-access-visual"><span>ACCESS FIT</span><b>CC <i>Listed</i></b><b>AD <i>Listed</i></b><b>ISL <i>Check each show</i></b><small>Sample listing · confirm with cinema</small></div>' },
  { title: 'Choose seats, or let Seatday find a group.', description: 'Select seats on the map or ask for an adjacent group near the centre of the screen.', art: `<div class="tour-seat-visual"><span>SCREEN</span><div>${Array.from({length:24},(_,i)=>`<i class="${[8,9,14,15].includes(i)?'picked':''}"></i>`).join('')}</div><small>4 seats together</small></div>` },
  { title: 'Review and save the plan.', description: 'Check seats and the demo total, then save the booking. This prototype does not take payment.', art: '<div class="tour-ticket-visual"><span class="ticket-check">✓</span><b>Movie night, sorted.</b><small>Show · seats · total</small><em>Sample booking</em></div>' }
];
function renderTour(index) {
  tourIndex = Math.max(0, Math.min(index, tourScenes.length - 1));
  const scene = tourScenes[tourIndex];
  document.querySelectorAll('[data-tour-step]').forEach((button, i) => {
    button.classList.toggle('active', i === tourIndex);
    button.setAttribute('aria-pressed', String(i === tourIndex));
  });
  document.querySelector('#tourKicker').textContent = `STEP ${tourIndex + 1} OF ${tourScenes.length}`;
  document.querySelector('#tourTitle').textContent = scene.title;
  document.querySelector('#tourDescription').textContent = scene.description;
  document.querySelector('#tourArt').innerHTML = scene.art;
  document.querySelector('#tourProgress').style.width = `${((tourIndex + 1) / tourScenes.length) * 100}%`;
  document.querySelector('#tourStatus').textContent = tourPlaying ? `Playing · step ${tourIndex + 1} of ${tourScenes.length}` : `Step ${tourIndex + 1} of ${tourScenes.length} · Use the buttons to explore`;
  const art = document.querySelector('#tourArt');
  art.classList.remove('tour-enter');
  void art.offsetWidth;
  art.classList.add('tour-enter');
}
function setTourPlaying(playing) {
  tourPlaying = playing;
  const button = document.querySelector('#tourPlay');
  button.textContent = playing ? 'Pause tour' : tourIndex === tourScenes.length - 1 ? 'Replay the tour' : 'Play the 4-step tour';
  button.setAttribute('aria-pressed', String(playing));
  document.querySelector('#tourStatus').textContent = playing ? `Playing · step ${tourIndex + 1} of ${tourScenes.length}` : `Step ${tourIndex + 1} of ${tourScenes.length} · Use the buttons to explore`;
}
function toggleTour() {
  if (tourPlaying) {
    clearInterval(tourTimer); tourTimer = null; setTourPlaying(false); return;
  }
  if (tourIndex === tourScenes.length - 1) renderTour(0);
  setTourPlaying(true);
  tourTimer = setInterval(() => {
    if (tourIndex >= tourScenes.length - 1) {
      clearInterval(tourTimer); tourTimer = null; setTourPlaying(false);
      document.querySelector('#tourStatus').textContent = 'Tour complete · Replay any time';
      return;
    }
    renderTour(tourIndex + 1);
  }, 3000);
}
function openModal() { backdrop.classList.add('show'); document.body.style.overflow = 'hidden'; }
function closeModal() { backdrop.classList.remove('show'); document.body.style.overflow = ''; clearInterval(liveRefreshTimer); liveRefreshTimer = null; }
function money(value) { return `₹${Math.round(value).toLocaleString('en-IN')}`; }
function safeBookings() {
  if (serverMode && authUser && Array.isArray(serverBookings)) return serverBookings;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch { return memoryBookings; }
}
function currentShowKey() {
  if (!state.show) return '';
  return `${state.movie.id}|${state.date}|${state.show.ci}|${state.show.time}`;
}
function unavailableSeats(showKey = currentShowKey()) {
  const taken = new Set(initialTaken);
  if (serverMode && liveTaken.has(showKey)) for (const seat of liveTaken.get(showKey)) taken.add(seat);
  for (const booking of safeBookings()) {
    if (booking.showKey === showKey) for (const seat of booking.seats || []) taken.add(seat);
  }
  return taken;
}
function seatPrice(code) { return code.startsWith('F') ? 480 : code.startsWith('E') ? 360 : 260; }
function totalFor(seats) { const subtotal = seats.reduce((sum, seat) => sum + seatPrice(seat), 0); return subtotal + Math.round(subtotal * .06); }
function steps(active) {
  return `<div class="steps"><span class="step ${active >= 1 ? 'active' : ''}">1</span><span class="step-label">Pick a show</span><i class="step-line"></i><span class="step ${active >= 2 ? 'active' : ''}">2</span><span class="step-label">Choose seats</span><i class="step-line"></i><span class="step ${active >= 3 ? 'active' : ''}">3</span><span class="step-label">You’re nearly there</span></div>`;
}
function renderMovies() {
  const query = state.query.toLowerCase().trim();
  const matchingCinema = query && cinemas.some(cinema => `${cinema.name} ${cinema.area}`.toLowerCase().includes(query));
  const list = movies.filter(movie => (state.lang === 'All' || movie.lang === state.lang) && (state.mood === 'All' || movie.moods.includes(state.mood)) && (!state.savedOnly || savedMovieIds.includes(movie.id)) && (!query || matchingCinema || `${movie.title} ${movie.lang} ${movie.genre} ${movie.tag}`.toLowerCase().includes(query)));
  grid.innerHTML = list.length ? list.map(movie => {
    const saved = savedMovieIds.includes(movie.id);
    const filmAccess = accessOptions.filter(([key]) => movie.access[key]);
    return `<article class="movie" data-movie="${movie.id}" tabindex="0" aria-label="See showtimes for ${movie.title}"><div class="poster ${movie.cls}"><span class="badge">${movie.tag}</span><button class="save-movie ${saved ? 'saved' : ''}" data-save="${movie.id}" aria-label="${saved ? 'Remove' : 'Save'} ${movie.title}" aria-pressed="${saved}" title="${saved ? 'Remove from saved movies' : 'Save movie'}">${saved ? '♥' : '♡'}</button><b>${movie.art}<small>${movie.sub}</small></b></div><div class="movie-info"><h3>${movie.title}</h3><div class="meta"><span>${movie.lang} · ${movie.rating} · ${movie.duration}</span><span class="rating">★ 8.4</span></div><div class="movie-access"><span>ACCESS INFO · DEMO</span>${filmAccess.map(([, , short]) => `<b>${short}</b>`).join('')}</div><span class="book-link">See showtimes</span></div></article>`;
  }).join('') : '<div class="empty">No films fit those picks yet. Try a different mood, language, or search.</div>';
}
function showStartMinutes(time) {
  const match = time.match(/(\d+):(\d+)\s(AM|PM)/);
  if (!match) return 0;
  let hour = Number(match[1]) % 12;
  if (match[3] === 'PM') hour += 12;
  return hour * 60 + Number(match[2]);
}
function movieRuntimeMinutes() {
  const match = state.movie.duration.match(/(?:(\d+)h)?\s*(?:(\d+)m)?/);
  return Number(match?.[1] || 0) * 60 + Number(match?.[2] || 0);
}
function finishTimeLabel(time) {
  const total = showStartMinutes(time) + movieRuntimeMinutes();
  const hour24 = Math.floor(total / 60) % 24;
  const hour = hour24 % 12 || 12;
  const minute = String(total % 60).padStart(2, '0');
  const period = hour24 >= 12 ? 'PM' : 'AM';
  return `Ends ${hour}:${minute} ${period}${total >= 1440 ? ' (+1 day)' : ''}`;
}
function fitsFinishBy(time) {
  return state.finishBy === 'any' || showStartMinutes(time) + movieRuntimeMinutes() <= Number(state.finishBy);
}
function finishByLabel() {
  return ({ '1260': '9:00 PM', '1320': '10:00 PM', '1380': '11:00 PM', '1440': 'midnight' })[state.finishBy] || 'any time';
}
function startGroupPoll() {
  state.groupPoll = { count: 2, voter: 0, picks: [] };
  renderPollSetup();
  openModal();
}
function renderPollSetup() {
  content.innerHTML = `<p class="kicker">SEATDAY GROUP PICK</p><h2 id="modalTitle">Find the film everyone’s up for.</h2><p class="sub">Pass one phone around. Everyone privately picks every film they’d be happy to watch.</p><div class="poll-setup"><label for="pollSize">How many people are choosing?<select id="pollSize">${Array.from({length:5},(_,i)=>`<option value="${i+2}" ${i===0?'selected':''}>${i+2} people</option>`).join('')}</select></label><button class="btn" id="beginPoll">Start the picks →</button></div><p class="poll-private">Votes stay hidden until everyone has picked. No account or group chat needed.</p>`;
}
function renderPollVote() {
  const poll = state.groupPoll;
  const picked = poll.picks[poll.voter] || [];
  content.innerHTML = `<p class="kicker">PRIVATE PICK · ${poll.voter + 1} OF ${poll.count}</p><h2 id="modalTitle">What would you watch?</h2><p class="sub">Choose all the films you’d be happy with. Your picks stay hidden from the next person.</p><div class="vote-grid">${movies.map(movie => `<button class="vote-movie ${picked.includes(movie.id)?'selected':''}" data-vote-movie="${movie.id}" aria-pressed="${picked.includes(movie.id)}"><span class="vote-art ${movie.cls}">${movie.art.replace('<br>',' ')}</span><span class="vote-info"><strong>${movie.title}</strong><small>${movie.lang} · ${movie.duration}</small></span></button>`).join('')}</div><div class="poll-footer"><small>${picked.length} picked · at least one needed</small><button class="btn" id="nextVoter" ${picked.length?'':'disabled'}>${poll.voter + 1 < poll.count ? 'Pass the phone →' : 'Reveal our match ✦'}</button></div>`;
}
function renderPollResults() {
  const poll = state.groupPoll;
  const ranked = movies.map(movie => ({movie, count: poll.picks.filter(picks => picks.includes(movie.id)).length})).sort((a,b)=>b.count-a.count || movies.indexOf(a.movie)-movies.indexOf(b.movie));
  const [best] = ranked;
  const leaders = ranked.filter(item => item.count === best.count);
  const everyone = best.count === poll.count;
  const tied = leaders.length > 1;
  content.innerHTML = `<p class="kicker">YOUR GROUP PICK</p><h2 id="modalTitle">${tied?'Your group has a few favourites.':everyone?'A unanimous movie night.':'The closest thing to a group yes.'}</h2><p class="sub">${tied?'Several films got the same number of yes votes. Choose one to see showtimes.':everyone?'Everyone’s in on this one.':'Here’s the film the most people are happy to see.'}</p><div class="poll-match"><strong>${tied?`${leaders.length} films tied with ${best.count} yes votes.`:`${best.count} of ${poll.count} people are up for ${best.movie.title}.`}</strong> ${tied?'The other picks are ranked below.':everyone?'No tie-break needed.':'The full shortlist is ranked by group interest below.'}</div><div class="poll-results">${ranked.map(({movie,count},index)=>`<div class="poll-result ${index<leaders.length?'winner':''}"><span class="result-art ${movie.cls}"></span><div><strong>${movie.title}</strong><small>${movie.lang} · ${movie.duration}</small></div>${tied&&index<leaders.length?`<button class="result-choose" data-poll-show="${movie.id}">Choose →</button>`:`<b>${count}/${poll.count} in</b>`}</div>`).join('')}</div>${tied?`<div class="poll-actions"><button class="link-button" id="restartPoll">Start another group pick</button></div>`:`<div class="poll-actions"><button class="btn" data-poll-show="${best.movie.id}">See ${best.movie.title} showtimes →</button><button class="link-button" id="restartPoll">Start another group pick</button></div>`}`;
}
function showtimes() {
  clearInterval(liveRefreshTimer);
  liveRefreshTimer = null;
  state.show = null;
  state.seats = [];
  const order = cinemas.map((cinema, ci) => ({ cinema, ci, price: 260 + ci * 20, distance: Number(cinema.area.match(/([\d.]+) km/)?.[1] || 999), first: Math.min(...cinema.times.map(showStartMinutes)) }));
  if (state.sort === 'price') order.sort((a, b) => a.price - b.price);
  if (state.sort === 'distance') order.sort((a, b) => a.distance - b.distance);
  if (state.sort === 'time') order.sort((a, b) => a.first - b.first);
  const visibleCinemas = order.map(({ cinema, ci }) => ({
    cinema,
    ci,
    times: cinema.times.map((time, ti) => ({ time, ti })).filter(({ time }) => fitsFinishBy(time))
  })).filter(({ cinema, times }) => state.accessFilters.every(key => cinema.access[key] && state.movie.access[key]) && times.length);
  const noMatches = state.accessFilters.length
    ? `No demo showtimes list all of these for ${state.movie.title}: ${state.accessFilters.map(key => accessOptions.find(([id]) => id === key)?.[1]).join(' + ')}.`
    : 'No cinemas are listed for these filters. Try a different finish time.';
  content.innerHTML = `
    <p class="kicker">CHOOSE A SHOW</p>
    <h2 id="modalTitle">${state.movie.title}</h2>
    <p class="sub">${state.movie.lang} · ${state.movie.genre} · ${state.movie.duration} · ${state.movie.rating}</p>
    ${steps(1)}
    <div class="date-row">${dates.map((date, index) => `<button class="date ${index === state.date ? 'active' : ''}" data-date="${index}">${date[0]}<b>${date[1]}</b></button>`).join('')}</div>
    <fieldset class="access-filters"><legend>Access fit <span>Choose all that matter</span></legend><div class="access-checks">${accessOptions.map(([key, label, short]) => `<label class="access-choice"><input type="checkbox" data-access="${key}" ${state.accessFilters.includes(key) ? 'checked' : ''}><span>${short}</span>${label}</label>`).join('')}</div></fieldset>
    <div class="show-controls">
      <label>Finish by <select id="finishBy" aria-label="Filter shows by finish time"><option value="any" ${state.finishBy === 'any' ? 'selected' : ''}>Any time</option><option value="1260" ${state.finishBy === '1260' ? 'selected' : ''}>9:00 PM</option><option value="1320" ${state.finishBy === '1320' ? 'selected' : ''}>10:00 PM</option><option value="1380" ${state.finishBy === '1380' ? 'selected' : ''}>11:00 PM</option><option value="1440" ${state.finishBy === '1440' ? 'selected' : ''}>Midnight</option></select></label>
      <label class="sort-control">Sort by <select id="showSort" aria-label="Sort cinemas"><option value="recommended" ${state.sort === 'recommended' ? 'selected' : ''}>Recommended</option><option value="price" ${state.sort === 'price' ? 'selected' : ''}>Lowest price</option><option value="distance" ${state.sort === 'distance' ? 'selected' : ''}>Closest first</option><option value="time" ${state.sort === 'time' ? 'selected' : ''}>Earliest show</option></select></label>
    </div>
    <p class="access-note">Access details and showtimes are sample data for this demo; confirm them with the cinema. End times use listed runtime and exclude trailers.</p>
    <div class="cinemas">${visibleCinemas.length ? visibleCinemas.map(({ cinema, ci, times }) => `<article class="cinema"><div><div class="cinema-name">${cinema.name}, Bengaluru</div><div class="cinema-meta">${cinema.area} · ${cinema.format}</div></div><span class="cinema-meta">⌖ nearby</span><div class="access-tags">${accessOptions.map(([key, label, short]) => { const available = cinema.access[key] && state.movie.access[key]; return `<span class="access-tag ${available ? '' : 'missing'}">${short} · ${available ? 'listed' : 'not listed'}</span>`; }).join('')}</div><div class="showtimes">${times.map(({ time, ti }) => `<button class="showtime" data-show="${ci}:${ti}">${time}<br><small>₹${260 + ci * 20} onwards</small><small class="finish-estimate">${finishTimeLabel(time)}</small></button>`).join('')}</div></article>`).join('') : `<div class="empty">${noMatches}</div>`}</div>`;
  openModal();
}
function renderSeatMap() {
  const taken = unavailableSeats();
  if (taken.has(state.focusSeat)) state.focusSeat = rows.flatMap(row => Array.from({ length: 12 }, (_, index) => `${row}${index + 1}`)).find(code => !taken.has(code)) || '';
  let seatRows = '';
  rows.forEach(row => {
    seatRows += `<div class="row"><span class="rowname" aria-hidden="true">${row}</span>`;
    for (let number = 1; number <= 12; number++) {
      if (number === 7) seatRows += '<span class="aisle" aria-hidden="true"></span>';
      const code = `${row}${number}`;
      const unavailable = taken.has(code);
      const selected = state.seats.includes(code);
      const premium = row === 'F';
      const price = money(seatPrice(code));
      seatRows += `<button type="button" class="seat ${premium ? 'premium' : ''} ${selected ? 'selected' : ''}" data-seat="${code}" ${unavailable ? 'disabled' : ''} tabindex="${state.focusSeat === code ? 0 : -1}" aria-pressed="${selected}" aria-label="Row ${row}, seat ${number}, ${unavailable ? 'booked' : selected ? 'selected' : 'available'}, ${premium ? 'premium' : 'standard'}, ${price}">${number}</button>`;
    }
    seatRows += `<span class="rowname" aria-hidden="true">${row}</span></div>`;
  });
  const total = totalFor(state.seats);
  const cinema = cinemas[state.show.ci];
  content.innerHTML = `<p class="kicker">${cinema.name}, Bengaluru</p><h2 id="modalTitle">Choose the seats you’ll love.</h2><p class="sub">${state.movie.title} · ${dates[state.date][2]} · ${state.show.time} · ${cinema.format.split(' · ')[0]}</p>${steps(2)}<div class="group-control"><label for="groupSize"><strong>How many of you?</strong><small>We’ll look for seats together.</small></label><select id="groupSize" aria-label="Number of seats">${Array.from({ length: 6 }, (_, index) => `<option value="${index + 1}" ${state.groupSize === index + 1 ? 'selected' : ''}>${index + 1} ${index === 0 ? 'person' : 'people'}</option>`).join('')}</select><button class="find-group" id="findGroup">Find seats together ✦</button></div><div class="screen-map"><div class="screenbar">SCREEN THIS WAY</div><div class="rows" role="group" aria-label="Seat map. Use arrow keys to move, then Enter or Space to select a seat.">${seatRows}</div><div class="legend"><span><i></i>Available</span><span><i class="sel"></i>Your seats</span><span><i class="sold"></i>Booked</span><span><i class="prem"></i>Premium seats</span></div><p class="keyboard-tip">Use arrow keys to move between seats. Press Enter or Space to choose.</p></div><p class="seat-guidance" id="seatGuidance" aria-live="polite">${state.seats.length ? `${state.seats.length} of ${state.groupSize} seats selected · ${state.seats.join(', ')}` : `Choose ${state.groupSize} seats, or let us find a group together.`}</p><div class="selection"><small>${state.seats.length ? `Your seats: <b>${state.seats.join(', ')}</b>` : 'Your seats will appear here.'}</small><strong>${money(total)} <small>incl. fees</small></strong><button class="btn" id="next" ${state.seats.length === state.groupSize ? '' : 'disabled'}>Review booking →</button></div>`;
}
async function refreshServerState(showKey = '') {
  if (!serverMode) return;
  const url = showKey ? apiUrl(`/api/bookings?showKey=${encodeURIComponent(showKey)}`) : apiUrl('/api/bookings');
  const response = await fetch(url, { cache: 'no-store', credentials: 'include', headers: apiHeaders() });
  if (!response.ok) throw new Error('Could not refresh bookings.');
  const data = await response.json();
  serverBookings = Array.isArray(data.bookings) ? data.bookings : [];
  memoryBookings = serverBookings;
  if (showKey) liveTaken.set(showKey, new Set(data.bookedSeats || []));
  renderBookings();
}
async function updateLiveSeats() {
  if (!serverMode || !state.show || !backdrop.classList.contains('show')) return;
  const key = currentShowKey();
  const old = Array.from(liveTaken.get(key) || []).sort().join(',');
  await refreshServerState(key);
  const now = Array.from(liveTaken.get(key) || []).sort().join(',');
  if (old !== now) {
    const taken = unavailableSeats(key);
    const before = state.seats.length;
    state.seats = state.seats.filter(seat => !taken.has(seat));
    renderSeatMap();
    if (state.seats.length < before) toast('One of your seats was just taken. We’ve updated the map.');
  }
}
function startLiveUpdates() {
  clearInterval(liveRefreshTimer);
  if (serverMode) liveRefreshTimer = setInterval(() => updateLiveSeats().catch(() => {}), 5000);
}
function contiguousCandidates(taken, count) {
  const candidates = [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    for (let start = 1; start <= 13 - count; start++) {
      const end = start + count - 1;
      if ((start <= 6 && end > 6) || (start <= 0) || end > 12) continue;
      const group = Array.from({ length: count }, (_, offset) => `${rows[rowIndex]}${start + offset}`);
      if (group.some(code => taken.has(code))) continue;
      const center = Math.abs((start + end) / 2 - 6.5);
      const rowPreference = Math.abs(rowIndex - 2.5);
      const premiumCost = group.filter(code => code.startsWith('F')).length * .8;
      candidates.push({ group, score: center + rowPreference * .55 + premiumCost });
    }
  }
  return candidates.sort((a, b) => a.score - b.score || a.group[0].localeCompare(b.group[0]));
}
function findGroup() {
  const taken = unavailableSeats();
  const best = contiguousCandidates(taken, state.groupSize)[0];
  if (!best) {
    state.seats = [];
    renderSeatMap();
    const guidance = document.querySelector('#seatGuidance');
    if (guidance) guidance.textContent = `We couldn’t find ${state.groupSize} seats together this time. Try a smaller group or choose seats yourself.`;
    return;
  }
  state.seats = best.group;
  state.focusSeat = best.group[0];
  renderSeatMap();
  document.querySelector('#seatGuidance').textContent = `Found a comfortable group in row ${best.group[0][0]}. Have a look!`;
  document.querySelector(`[data-seat="${best.group[0]}"]`)?.focus({ preventScroll: true });
}
function renderBookings() {
  const bookings = safeBookings();
  document.querySelector('.bookings-note').textContent = authUser ? 'Your verified tickets are saved with your account.' : 'Your guest tickets stay on this device.';
  document.querySelector('#bookingCount').textContent = String(bookings.length);
  document.querySelector('#clearBookings').hidden = bookings.length === 0 || (serverMode && Boolean(authUser));
  const list = document.querySelector('#bookingsList');
  if (!bookings.length) {
    list.innerHTML = '<div class="booking-empty">No bookings yet. Once you pick your seats, your plans will be here.</div>';
    return;
  }
  list.innerHTML = bookings.slice().reverse().map(booking => {
    const savedTotal = Number(booking.total);
    const calculatedTotal = Array.isArray(booking.seats) && booking.seats.length ? totalFor(booking.seats) : savedTotal;
    const shownTotal = savedTotal >= calculatedTotal ? savedTotal : calculatedTotal;
    return `<article class="booking-record"><span class="booking-check">✓</span><div><strong>${booking.movieTitle}</strong><small>${booking.cinema} · ${booking.date} · ${booking.time}</small><small>Seats ${booking.seats.join(', ')}</small></div><b>${money(shownTotal)}</b></article>`;
  }).join('');
}
function checkout() {
  const subtotal = state.seats.reduce((sum, seat) => sum + seatPrice(seat), 0);
  const fee = Math.round(subtotal * .06);
  const snack = state.snacks ? 220 : 0;
  const cinema = cinemas[state.show.ci];
  content.innerHTML = `<p class="kicker">ONE LAST LOOK</p><h2 id="modalTitle">Your movie night is almost set.</h2><p class="sub">${state.movie.title} · ${dates[state.date][2]} · ${state.show.time}</p>${steps(3)}<div class="checkout"><div><label class="field">Email address<input id="email" type="email" placeholder="you@example.com" autocomplete="email" value="${authUser ? escapeHTML(authUser.email) : ''}" required></label><label class="field">Mobile number<input id="phone" type="tel" placeholder="Your number" autocomplete="tel" required></label><label class="snack"><input type="checkbox" id="snack" ${state.snacks ? 'checked' : ''}> Add a popcorn and drink combo <strong>₹220</strong></label><button class="btn pay" id="payNow">Pay securely with Razorpay · ${money(subtotal + fee + snack)}</button><p class="fine">Razorpay Test Mode · no real money will be charged.</p></div><aside class="summary"><h3>Here’s your plan</h3><div class="sumline"><span>${state.seats.length} × ${state.movie.title}</span><b>${money(subtotal)}</b></div><div class="sumline"><span>Booking fee</span><b>${money(fee)}</b></div>${state.snacks ? `<div class="sumline"><span>Snacks</span><b>₹220</b></div>` : ''}<div class="sumline"><span>Seats</span><b>${state.seats.join(', ')}</b></div><div class="sumline total"><span>Total</span><b>${money(subtotal + fee + snack)}</b></div></aside></div>`;
}
function showConfirmation(booking) {
  content.innerHTML = `<div class="confirmation"><div class="check">✓</div><p class="kicker">ALL SET</p><h2 id="modalTitle">It’s a movie night!</h2><p class="sub">${authUser ? 'Your booking is saved to your Seatday account.' : 'Your booking is saved on this device.'}</p><div class="ticket"><h3>${booking.movieTitle}</h3><p>${booking.cinema}, Bengaluru</p><p>${booking.date} · ${booking.time}</p><p>Your seats: ${booking.seats.join(', ')}</p><div class="qr" aria-label="Sample ticket QR pattern"></div><p style="text-align:center">Sample ticket for this demo</p></div><button class="btn pay" id="done">Back to movies</button></div>`;
}
async function saveBooking(booking) {
  if (serverMode) {
    const response = await fetch(apiUrl('/api/bookings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...booking, snacks: state.snacks })
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 409) return { ok: false, conflict: true, message: data.error };
    if (!response.ok) return { ok: false, message: data.error || 'We couldn’t save your seats. Please try again.' };
    await refreshServerState();
    await refreshServerState(booking.showKey);
    return { ok: true, booking: data.booking };
  }
  const reserve = () => {
    const current = safeBookings();
    const conflicts = new Set(current.filter(item => item.showKey === booking.showKey).flatMap(item => item.seats));
    if (booking.seats.some(seat => conflicts.has(seat) || initialTaken.has(seat))) return { ok: false, conflict: true };
    const next = [...current, booking];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      memoryBookings = next;
      return { ok: true, booking };
    } catch {
      return { ok: false, conflict: false };
    }
  };
  if (navigator.locks?.request) return navigator.locks.request('seatday-booking-lock', reserve);
  return reserve();
}
async function confirmBooking() {
  if (!serverMode) { toast('Razorpay checkout needs the live booking service.'); return; }
  if (state.seats.length !== state.groupSize) {
    toast(`Choose ${state.groupSize} seats first and we’ll save them for you.`);
    return;
  }
  const email = document.querySelector('#email').value.trim();
  const phone = document.querySelector('#phone').value.trim();
  if (!email || !phone) {
    toast('Add your email and number so we can send your tickets.');
    return;
  }
  const subtotal = state.seats.reduce((sum, seat) => sum + seatPrice(seat), 0);
  const total = subtotal + Math.round(subtotal * .06) + (state.snacks ? 220 : 0);
  const cinema = cinemas[state.show.ci];
  const booking = { id: `sw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, showKey: currentShowKey(), movieId: state.movie.id, movieTitle: state.movie.title, cinema: cinema.name, date: dates[state.date][2], time: state.show.time, seats: [...state.seats], total, email, phone, createdAt: new Date().toISOString() };
  const button = document.querySelector('#payNow');
  button.disabled = true;
  button.textContent = 'Opening secure checkout…';
  try {
    const orderResponse = await fetch(apiUrl('/api/payments/order'), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...apiHeaders() }, body: JSON.stringify({ booking: { ...booking, snacks: state.snacks } }) });
    const order = await orderResponse.json();
    if (!orderResponse.ok) throw new Error(order.error || 'Could not start checkout.');
    if (!window.Razorpay) await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://checkout.razorpay.com/v1/checkout.js'; script.onload = resolve; script.onerror = () => reject(new Error('Could not load Razorpay Checkout.')); document.head.appendChild(script); });
    const checkout = new window.Razorpay({ key: order.keyId, amount: order.amount, currency: order.currency, order_id: order.orderId, name: 'Seatday', description: `${booking.movieTitle} · ${booking.seats.join(', ')}`, prefill: { name: '', email, contact: phone }, theme: { color: '#172823' }, handler: async response => {
      try {
        const verified = await fetch(apiUrl('/api/payments/verify'), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...apiHeaders() }, body: JSON.stringify(response) });
        const data = await verified.json();
        if (!verified.ok) throw new Error(data.error || 'Payment verification failed.');
        if (authUser) { await refreshServerState(); await refreshServerState(booking.showKey); }
        else { const guestBookings = safeBookings(); writeList(STORAGE_KEY, [...guestBookings, data.booking]); memoryBookings = [...guestBookings, data.booking]; }
        state.seats = []; renderBookings(); showConfirmation(data.booking);
      } catch (error) { toast(error.message || 'We could not verify the payment. Contact support before paying again.'); button.disabled = false; button.textContent = `Retry verification · ${money(total)}`; }
    }, modal: { ondismiss: () => { button.disabled = false; button.textContent = `Pay securely with Razorpay · ${money(total)}`; } } });
    checkout.on('payment.failed', response => { button.disabled = false; button.textContent = `Pay securely with Razorpay · ${money(total)}`; toast(response.error?.description || 'Payment did not complete. No booking was saved.'); });
    checkout.open();
  } catch (error) {
    button.disabled = false; button.textContent = `Pay securely with Razorpay · ${money(total)}`; toast(error.message || 'Could not start Razorpay checkout.'); return;
  }
  return;
  /* Legacy demo booking path is intentionally not used for payment checkout. */
  let result;
  if (!result.ok) {
    if (serverMode && result.conflict) await refreshServerState(booking.showKey).catch(() => {});
    const taken = unavailableSeats(booking.showKey);
    state.seats = state.seats.filter(seat => !taken.has(seat));
    renderSeatMap();
    toast(result.message || (result.conflict ? 'One of those seats was just taken. Please choose another.' : 'We couldn’t save your booking. Please try again.'));
    return;
  }
  const savedBooking = result.booking;
  state.seats = [];
  renderBookings();
  showConfirmation(savedBooking);
}
function moveSeatFocus(code, key) {
  const taken = unavailableSeats();
  const rowIndex = rows.indexOf(code[0]);
  const seatNumber = Number(code.slice(1));
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const direction = key === 'ArrowRight' ? 1 : -1;
    for (let number = seatNumber + direction; number >= 1 && number <= 12; number += direction) {
      const target = `${code[0]}${number}`;
      if (!taken.has(target)) { state.focusSeat = target; document.querySelector(`[data-seat="${target}"]`)?.focus(); return; }
    }
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const direction = key === 'ArrowDown' ? 1 : -1;
    for (let row = rowIndex + direction; row >= 0 && row < rows.length; row += direction) {
      const target = `${rows[row]}${seatNumber}`;
      if (!taken.has(target)) { state.focusSeat = target; document.querySelector(`[data-seat="${target}"]`)?.focus(); return; }
    }
  }
}
function toggleSeat(code) {
  if (unavailableSeats().has(code)) return;
  if (state.seats.includes(code)) state.seats = state.seats.filter(seat => seat !== code);
  else if (state.seats.length < state.groupSize) state.seats.push(code);
  else { toast(`You’ve picked all ${state.groupSize} seats. Remove one before choosing another.`); return; }
  state.seats.sort((a, b) => rows.indexOf(a[0]) - rows.indexOf(b[0]) || Number(a.slice(1)) - Number(b.slice(1)));
  state.focusSeat = code;
  renderSeatMap();
  document.querySelector(`[data-seat="${code}"]`)?.focus({ preventScroll: true });
}
function selectMovie(movieId) {
  state.movie = movies.find(movie => movie.id === movieId) || movies[0];
  state.date = 0;
  state.groupSize = 2;
  state.seats = [];
  showtimes();
}
grid.addEventListener('click', event => {
  const save = event.target.closest('[data-save]');
  if (save) { event.stopPropagation(); toggleSaved(save.dataset.save); return; }
  const card = event.target.closest('[data-movie]');
  if (card) selectMovie(card.dataset.movie);
});
grid.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('[data-movie]')) event.target.click(); });
document.querySelector('[data-book]').addEventListener('click', () => selectMovie('beyond'));
document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-lang]').forEach(item => item.classList.remove('on'));
  button.classList.add('on'); state.lang = button.dataset.lang; renderMovies();
}));
document.querySelectorAll('[data-mood]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-mood]').forEach(item => item.classList.remove('on'));
  button.classList.add('on'); state.mood = button.dataset.mood; renderMovies();
}));
document.querySelector('#search').addEventListener('input', event => { state.query = event.target.value; renderMovies(); });
document.querySelector('#city').addEventListener('click', () => toast('Bengaluru is the only city in this demo so far.'));
document.querySelector('#how').addEventListener('click', () => {
  document.querySelector('#howTour').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!tourPlaying) toggleTour();
});
document.querySelector('#tourPlay').addEventListener('click', toggleTour);
document.querySelectorAll('[data-tour-step]').forEach(button => button.addEventListener('click', () => {
  clearInterval(tourTimer); tourTimer = null; setTourPlaying(false); renderTour(Number(button.dataset.tourStep));
}));
renderTour(0);
document.querySelector('#browse').addEventListener('click', () => selectMovie(state.movie.id));
document.querySelector('#groupPick').addEventListener('click', startGroupPoll);
document.querySelector('#accessLink').addEventListener('click', event => { event.preventDefault(); document.querySelector('#movies').scrollIntoView({ behavior: 'smooth' }); });
document.querySelector('#offers').addEventListener('click', event => { event.preventDefault(); state.sort = 'price'; selectMovie(state.movie.id); });
document.querySelector('#savedNav').addEventListener('click', event => { event.preventDefault(); state.savedOnly = true; updateSavedCount(); renderMovies(); document.querySelector('#movies').scrollIntoView({ behavior: 'smooth' }); });
document.querySelector('#savedOnly').addEventListener('click', () => { state.savedOnly = !state.savedOnly; updateSavedCount(); renderMovies(); });
document.querySelector('#allMovies').addEventListener('click', () => {
  state.lang = 'All'; state.mood = 'All'; state.savedOnly = false; state.query = ''; document.querySelector('#search').value = '';
  document.querySelectorAll('[data-lang]').forEach(button => button.classList.toggle('on', button.dataset.lang === 'All'));
  document.querySelectorAll('[data-mood]').forEach(button => button.classList.toggle('on', button.dataset.mood === 'All'));
  updateSavedCount(); renderMovies();
});
document.querySelector('#login').addEventListener('click', openLogin);
function updateLoginButton() {
  const button = document.querySelector('#login');
  button.textContent = authUser ? 'Account' : 'Log in';
  button.setAttribute('aria-label', authUser ? `Account for ${authUser.email}` : 'Log in');
  button.title = authUser ? authUser.email : 'Log in';
}
function openLogin() {
  if (authUser) {
    content.innerHTML = `<div class="account-panel"><p class="eyebrow">SEATDAY ACCOUNT</p><h2 id="modalTitle">You’re signed in.</h2><p class="account-email">${escapeHTML(authUser.email)}</p><p>Your verified bookings are saved to this account.</p><div class="account-actions"><button class="btn auth-submit" id="viewAccountBookings" type="button">View my bookings</button><button class="guest-button" id="logoutButton" type="button">Sign out</button></div></div>`;
    openModal();
    document.querySelector('#viewAccountBookings').addEventListener('click', () => { closeModal(); document.querySelector('#my-bookings').scrollIntoView({ behavior: 'smooth' }); });
    document.querySelector('#logoutButton').addEventListener('click', async () => {
      try {
        const response = await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'include', headers: apiHeaders() });
        if (!response.ok) throw new Error();
        authToken = ''; try { localStorage.removeItem(AUTH_TOKEN_KEY); } catch {}
        authUser = null; serverBookings = null; updateLoginButton(); renderBookings(); closeModal(); toast('You’ve signed out. You can keep exploring as a guest.');
      } catch { toast('We couldn’t sign you out right now. Please try again.'); }
    });
    return;
  }
  let mode = 'login';
  const renderForm = () => {
  content.innerHTML = `<div class="login-page">
    <section class="login-story" aria-label="Seatday membership">
      <a class="login-brand" href="#"><span class="brand-icon">s</span> seatday</a>
      <div class="login-story-copy"><span class="login-kicker"><i></i> YOUR NEXT NIGHT OUT</span><h2>Good films.<br>Better together.</h2><p>Keep your plans close and make your next movie night easy to pick up.</p><div class="login-perks"><span><b>01</b> Your movie plans in one place</span><span><b>02</b> A seat plan ready when you are</span></div></div>
      <small class="login-story-foot">A little more movie night, a little less planning.</small>
    </section>
    <section class="login-form-side"><div class="login-form-head"><p class="eyebrow">WELCOME TO SEATDAY</p><h2>${mode === 'signup' ? 'Create your account' : 'Sign in'}</h2><p>${mode === 'signup' ? 'Save your movie plans and bookings together.' : 'Pick up your plans wherever you left off.'}</p></div>
      <form id="loginForm" class="login-form">
        <label class="auth-field">Email address<input id="loginEmail" name="email" type="email" placeholder="you@example.com" autocomplete="email" required></label>
        <label class="auth-field">Password<span class="password-wrap"><input id="loginPassword" name="password" type="password" placeholder="${mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" minlength="${mode === 'signup' ? 8 : 1}" required><button type="button" class="password-toggle" id="togglePassword" aria-label="Show password">Show</button></span></label>
        ${mode === 'login' ? '<button type="button" class="forgot-link" id="forgotPassword">Forgot password?</button>' : ''}
        <p class="auth-message" id="authMessage" role="status" aria-live="polite"></p>
        <button class="btn auth-submit" type="submit">${mode === 'signup' ? 'Create account' : 'Sign in'} <span aria-hidden="true">→</span></button>
      </form>
      <div class="auth-divider"><span>OR</span></div><button class="guest-button" id="continueGuest" type="button">Continue as a guest</button>
      <p class="auth-signup">${mode === 'signup' ? 'Already have an account?' : 'New to Seatday?'} <button id="switchAuth" type="button">${mode === 'signup' ? 'Sign in' : 'Create an account'}</button></p>
      <p class="auth-demo"><span>ⓘ</span> Guest bookings stay on this device. Sign in to keep bookings with your account.</p>
    </section>
  </div>`;
  document.querySelector('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const email = document.querySelector('#loginEmail');
    const password = document.querySelector('#loginPassword');
    const message = document.querySelector('#authMessage');
    const submit = document.querySelector('.auth-submit');
    submit.disabled = true; message.textContent = '';
    try {
      const response = await fetch(apiUrl(mode === 'signup' ? '/api/auth/signup' : '/api/auth/login'), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...apiHeaders() }, body: JSON.stringify({ email: email.value.trim(), password: password.value }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'We couldn’t sign you in. Please try again.');
      authUser = data.user; authToken = data.token || ''; try { localStorage.setItem(AUTH_TOKEN_KEY, authToken); } catch {} updateLoginButton();
      await refreshServerState().catch(() => {});
      closeModal(); toast(mode === 'signup' ? 'Your Seatday account is ready.' : 'Welcome back to Seatday.');
    } catch (error) {
      message.textContent = error.message || 'Could not reach Seatday. Please try again.';
      submit.disabled = false;
    }
  });
  document.querySelector('#togglePassword').addEventListener('click', event => {
    const input = document.querySelector('#loginPassword');
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    event.currentTarget.textContent = visible ? 'Hide' : 'Show';
    event.currentTarget.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  });
  document.querySelector('#forgotPassword')?.addEventListener('click', () => toast('Password reset isn’t available yet. You can keep exploring as a guest.'));
  document.querySelector('#switchAuth').addEventListener('click', () => { mode = mode === 'signup' ? 'login' : 'signup'; renderForm(); });
  document.querySelector('#continueGuest').addEventListener('click', closeModal);
  document.querySelector('#loginEmail').focus();
  };
  renderForm(); openModal();
}
document.querySelectorAll('.notify').forEach(button => {
  const alertId = button.dataset.alert;
  const update = () => { const active = releaseAlerts.includes(alertId); button.classList.toggle('is-on', active); button.textContent = active ? '✓ Saved to release radar' : '＋ Add to release radar'; };
  update();
  button.addEventListener('click', () => {
    releaseAlerts = releaseAlerts.includes(alertId) ? releaseAlerts.filter(id => id !== alertId) : [...releaseAlerts, alertId];
    writeList(ALERT_KEY, releaseAlerts); update();
    toast(releaseAlerts.includes(alertId) ? 'Added to your release radar on this device.' : 'Release alert removed.');
  });
});
document.querySelector('#close').addEventListener('click', closeModal);
backdrop.addEventListener('click', event => { if (event.target === backdrop) closeModal(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
content.addEventListener('click', async event => {
  if (event.target.closest('#beginPoll')) {
    state.groupPoll.count = Number(document.querySelector('#pollSize').value);
    state.groupPoll.voter = 0;
    state.groupPoll.picks = [];
    renderPollVote(); return;
  }
  const voteMovie = event.target.closest('[data-vote-movie]');
  if (voteMovie) {
    const picks = state.groupPoll.picks[state.groupPoll.voter] || [];
    const movieId = voteMovie.dataset.voteMovie;
    state.groupPoll.picks[state.groupPoll.voter] = picks.includes(movieId) ? picks.filter(id => id !== movieId) : [...picks, movieId];
    renderPollVote(); return;
  }
  if (event.target.closest('#nextVoter')) {
    if (state.groupPoll.voter + 1 < state.groupPoll.count) { state.groupPoll.voter++; renderPollVote(); }
    else renderPollResults();
    return;
  }
  if (event.target.closest('#restartPoll')) { startGroupPoll(); return; }
  const pollShow = event.target.closest('[data-poll-show]');
  if (pollShow) { selectMovie(pollShow.dataset.pollShow); return; }
  const date = event.target.closest('[data-date]');
  if (date) { state.date = Number(date.dataset.date); showtimes(); return; }
  const show = event.target.closest('[data-show]');
  if (show) {
    const [ci, ti] = show.dataset.show.split(':').map(Number);
    state.show = { ci, time: cinemas[ci].times[ti] };
    state.seats = []; state.focusSeat = 'A1';
    if (serverMode) {
      try { await refreshServerState(currentShowKey()); }
      catch { toast('Live seats are taking a moment to load. Please try again.'); }
    }
    renderSeatMap(); startLiveUpdates(); return;
  }
  if (event.target.closest('#findGroup')) { findGroup(); return; }
  const seat = event.target.closest('[data-seat]');
  if (seat && !seat.disabled) { toggleSeat(seat.dataset.seat); return; }
  if (event.target.closest('#next')) { checkout(); return; }
  if (event.target.closest('#payNow')) { await confirmBooking(); return; }
  if (event.target.closest('#done')) { closeModal(); document.querySelector('#my-bookings').scrollIntoView({ behavior: 'smooth' }); return; }
});
content.addEventListener('change', event => {
  if (event.target.id === 'showSort') { state.sort = event.target.value; showtimes(); }
  if (event.target.matches('[data-access]')) {
    const key = event.target.dataset.access;
    state.accessFilters = event.target.checked ? [...new Set([...state.accessFilters, key])] : state.accessFilters.filter(item => item !== key);
    showtimes();
  }
  if (event.target.id === 'finishBy') { state.finishBy = event.target.value; showtimes(); }
  if (event.target.id === 'groupSize') { state.groupSize = Number(event.target.value); state.seats = []; findGroup(); }
  if (event.target.id === 'snack') { state.snacks = event.target.checked; checkout(); }
});
content.addEventListener('keydown', event => {
  const seat = event.target.closest('[data-seat]');
  if (!seat || !event.key.startsWith('Arrow')) return;
  event.preventDefault(); moveSeatFocus(seat.dataset.seat, event.key);
});
document.querySelector('#clearBookings').addEventListener('click', () => {
  try { localStorage.removeItem(STORAGE_KEY); memoryBookings = []; renderBookings(); if (state.show) renderSeatMap(); toast('Your demo bookings are cleared.'); }
  catch { toast('We couldn’t clear the demo bookings. Please try again.'); }
});
window.addEventListener('storage', event => {
  if (serverMode) return;
  if (event.key !== STORAGE_KEY) return;
  memoryBookings = safeBookings();
  renderBookings();
  if (state.show && backdrop.classList.contains('show')) {
    const taken = unavailableSeats();
    state.seats = state.seats.filter(seat => !taken.has(seat));
    renderSeatMap();
  }
});
async function boot() {
  updateSavedCount();
  renderMovies();
  renderBookings();
  try {
    const session = await fetch(apiUrl('/api/auth/me'), { cache: 'no-store', credentials: 'include', headers: apiHeaders() });
    if (session.ok) authUser = (await session.json()).user;
    else if (session.status === 401 && authToken) { authToken = ''; try { localStorage.removeItem(AUTH_TOKEN_KEY); } catch {} }
    updateLoginButton();
    const response = await fetch(apiUrl('/api/bookings'), { cache: 'no-store', credentials: 'include', headers: apiHeaders() });
    if (!response.ok) throw new Error('No booking server');
    const data = await response.json();
    serverMode = true;
    serverBookings = Array.isArray(data.bookings) ? data.bookings : [];
    memoryBookings = serverBookings;
  } catch { serverMode = false; }
  renderBookings();
}
boot();
