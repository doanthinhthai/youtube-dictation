import {storageHTML} from './storage-ui.js';
import {MAX_UPLOAD_BYTES,MAX_UPLOAD_LABEL} from './limits.js';
import {escapeHTML as e,compare,tokens,parseSubtitles,formatTime as ft,dayKey} from './core.js';
import {SegmentPlayer,segmentBounds,defaultShortcuts,keyCombo,displayCombo,validShortcut,submissionAction} from './practice.js';
import {languageHTML,shortcutHTML,playbackForm} from './learning-ui.js';
import { assertGuestVocabularyLimit, newDeckWords, parseWordDetails, toeicDecks, vocabularyIdentity, wordDetails, wordKey } from './vocabulary.js';
import { notebookEntries, vocabularyDetailRow, vocabularyForm, vocabularyPage } from './vocabulary-ui.js';
import { setDeleted, visibleVocabulary } from './vocabulary-sync.js';
import { libraryFromBackup, savedLibraryOperation } from './vocabulary-library.js';
import { createSnapshotReviewSource, localReviewSnapshot } from './vocabulary-review-source.js';
import { changedCardContent } from './vocabulary-card-edit.js';
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
const paths={wave:'M3 10v4m4-8v12m5-16v20m5-17v14m4-10v6',home:'m3 10 9-7 9 7v10H3zm6 10v-7h6v7',library:'M4 4h5v16H4zm8 0h4v16h-4zm6 1 3-1 4 15-3 1',play:'m8 5 11 7-11 7Z',pause:'M7 5h3v14H7zm7 0h3v14h-3',back:'m14 6-6 6 6 6',next:'m10 6 6 6-6 6',repeat:'M18 3l3 3-3 3M3 11V9a3 3 0 0 1 3-3h15M6 21l-3-3 3-3m15-2v2a3 3 0 0 1-3 3H3',book:'M12 5c-4-3-8-1-9 0v15c3-2 6-2 9 0 3-2 6-2 9 0V5c-3-2-6-2-9 0Zm0 0v15',chart:'M4 20V11m7 9V4m7 16v-7M2 21h20',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6 2 3 3-1 1 3 3 2-1 3 1 3-3 2-1 3-3-1-2 3-2-3-3 1-1-3-3-2 1-3-1-3 3-2 1-3 3 1Z',plus:'M12 5v14M5 12h14',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 6 6',upload:'M12 16V3m-5 5 5-5 5 5M3 14v7h18v-7',mic:'M9 4a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v4m-4 0h8',link:'m9 15 6-6M8 17l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2-1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',check:'m5 12 4 4L20 5',close:'m6 6 12 12M6 18 18 6',clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4v6l4 2',target:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',flame:'M12 2c1 6 7 7 7 13a7 7 0 0 1-14 0c0-3 1-5 4-8 0 4 2 5 3 5 2-2 1-6 0-10Z',help:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM9 8a3 3 0 0 1 6 0c0 3-3 2-3 5m0 3v1',download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',edit:'m15 4 5 5M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1Z',menu:'M4 6h16M4 12h16M4 18h16',headphones:'M4 14v-3a8 8 0 0 1 16 0v3M4 13H2v7h5v-7Zm16 0h2v7h-5v-7Z',building:'M4 21V6h11v15m0-11h5v11M8 9h3m-3 4h3m-3 4h3M2 21h20',plane:'m2 13 8-2V4l2-2 2 2v7l8 2v3l-8-1v5l3 2H7l3-2v-5l-8 1Z',case:'M3 7h18v13H3Zm5 0V3h8v4M3 11c6 4 12 4 18 0m-9 0v4',hotel:'M3 21V3h18v18M8 7h2m4 0h2M8 11h2m4 0h2M9 21v-5h6v5',box:'m3 7 9-5 9 5v12l-9 4-9-4Zm0 0 9 5 9-5m-9 5v11M7 5l10 5',users:'M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-7 16v-3c0-6 14-6 14 0v3m1-16a3 3 0 0 1 0 6m2 3c3 0 3 4 3 7',leaf:'M20 3C6 1 1 8 6 15c7 6 15-1 14-12ZM3 21 17 7',food:'M4 3v7h6V3M7 3v19m10-19c-4 6-4 10 1 10m0-10v19',wallet:'M3 6h17v15H3Zm0 0V3h15v3m-3 6h7v5h-7Z',store:'M3 10h18l-2-7H5ZM4 10v11h16V10M9 21v-7h6v7',speaker:'m3 9 10-5v16L3 15Zm10-5v16m4-12c3 2 3 6 0 8m3-11c5 4 5 10 0 14'};
const icon=(name,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.wave}"/></svg>`;

const scene = {
  'Văn phòng': ['building', 'lavender'],
  'Du lịch': ['plane', 'blue'],
  'Tuyển dụng': ['case', 'peach'],
  'Khách sạn': ['hotel', 'rose'],
  'Vận chuyển': ['box', 'mint'],
  'Hội nghị': ['users', 'blue'],
  'Cơ sở vật chất': ['leaf', 'mint'],
  'Nhà hàng': ['food', 'peach'],
  'Tài chính': ['wallet', 'lavender'],
  'Mua sắm': ['store', 'rose'],
  'Quảng cáo': ['speaker', 'mint'],
};
let storage={mode:'unknown'},hydrated=false,stateDirty=false,saveRevision=0;
let library=[],status={ai:false,models:{}},page='home',filter='all',query='',partFilter='all',levelFilter='all',current=null,index=0,reviewMode=false,reviewIndices=null;
const defaults={settings:{speed:1,repeat:1,gap:1,autoNext:false,goal:15,model:'small.en',leadIn:.1,tailOut:.15,stopOnCheck:true,autoPlay:false,shortcuts:{...defaultShortcuts}},progress:{},words:[],days:{}};
let state=structuredClone(defaults),saveTimer,saveQueue=Promise.resolve(),playing=false,ab=null,activeJob=null,importMode='file',draft=null,record=null,recordStream=null,recordTimer=null,player=null;
const languageCache=new Map();
const online=globalThis.dictaOnline;
let embeddedMedia = null;
const playbackMedia = () => embeddedMedia || $('#media');
let lessonSelection=0;
let vocabularyLibraryMount;
const dialog=$('#modal');let lastFocus=null;
function storeDraft(value){try{if(value)localStorage.setItem('dicta-draft',JSON.stringify(value));else localStorage.removeItem('dicta-draft');}catch{}}
function pendingJob(value){try{if(value)localStorage.setItem('dicta-pending',JSON.stringify(value));else localStorage.removeItem('dicta-pending');}catch{}}
function toast(message,error=false) {const div=document.createElement('div');div.className='toast'+(error?' error':'');div.textContent=message;$('#toasts').append(div);setTimeout(()=>div.remove(),5000);}
async function api(url,options={}) {if(online)return online.api(url,options);const res=await fetch(url,{...options,headers:{...(options.body&&typeof options.body==='string'?{'Content-Type':'application/json'}:{}),...options.headers}});const value=await res.json();if(!res.ok)throw new Error(value.error||'Yêu cầu thất bại.');return value;}
function recordOnline() {
  try { online.recordState(state); stateDirty = false; }
  catch { toast('Chưa lưu được tiến độ trên thiết bị. Hãy kiểm tra dung lượng trình duyệt.', true); }
}

function touchDraft(answer) {
  if (online) answer.editedAt = Math.max(Date.now(), (answer.editedAt || 0) + 1);
}

function confirmDeleteLesson(lesson) {
  const copy = online
    ? 'Bài sẽ bị xóa khỏi thư viện của bạn. Audio được giải phóng nếu không còn bài sử dụng.'
    : 'Bài sẽ bị xóa khỏi thư viện. File gốc vẫn ở thư mục data.';
  modal('Xóa bài nghe này?', '<p><b>' + e(lesson.title) + '</b></p><p>' + copy +
    '</p><div class="modal-footer"><button class="btn secondary" data-action="close-modal">Giữ bài</button>' +
    '<button class="btn danger" data-action="confirm-delete">Xóa bài</button></div>');
}

function wholePracticeView(lesson) {
  const progress = state.progress[lesson.id] ??= { index: 0, answers: {} };
  const saved = progress.answers.whole ??= { text: '', checks: 0 };
  const transcript = lesson.transcript || lesson.segments.map(cue => cue.text).join('\n');
  const media = lesson.kind === 'youtube'
    ? '<div class="youtube-player"><div id="whole-youtube"></div></div>'
    : '<audio id="media" controls preload="metadata" src="' + e(lesson.media) + '"></audio>';
  shell('<div class="practice-head"><div class="row between"><button class="text-btn" data-nav="library">Về thư viện</button>' +
    '<button class="icon-btn" data-action="delete-lesson" aria-label="Xóa bài này">' + icon('trash') + '</button></div>' +
    '<h1>' + e(lesson.title) + '</h1></div><section class="panel panel-pad whole-practice">' +
    '<div class="row between"><h2>Luyện cả bài</h2><button class="btn secondary" data-action="edit-timing">Đánh dấu mốc từng câu</button></div>' + media +
    '<label class="field" for="whole-answer">Lời bạn nghe được<textarea id="whole-answer" maxlength="125000" rows="9" spellcheck="false">' +
    e(saved.text) + '</textarea></label><button class="btn primary" id="whole-check">Kiểm tra</button>' +
    '<p role="status" id="whole-feedback">' + (saved.checks ? 'Lần chấm gần nhất: ' + e(saved.score) + '%' : '') + '</p>' +
    '<details><summary>Xem lời thoại</summary><p class="full-transcript">' + e(transcript) + '</p></details></section>');
  if (lesson.kind === 'youtube') embeddedMedia = online.mountYouTube($('#whole-youtube'), lesson.youtubeId);
  const input = $('#whole-answer');
  input.addEventListener('input', () => {
    saved.text = input.value;
    touchDraft(saved);
    persist();
  });
  const checkButton = $('#whole-check');
  const check = async () => {
    if (checkButton.disabled) return;
    const actual = input.value;
    const feedback = $('#whole-feedback');
    if (!tokens(actual).length) { feedback.textContent = 'Hãy nhập lời bạn nghe được.'; return; }
    if (state.settings.stopOnCheck) stop();
    checkButton.disabled = true;
    feedback.textContent = 'Đang chấm…';
    const gradedAt = Math.max(Date.now(), (saved.gradedAt || 0) + 1);
    try {
      const score = await online.scoreWhole(transcript, actual);
      if (!saved.checks) saved.firstScore = score;
      saved.text = input.value;
      saved.checkedText = actual;
      saved.score = score;
      saved.checks++;
      saved.gradedAt = gradedAt;
      saved.editedAt = Math.max(saved.editedAt || 0, gradedAt);
      today().checks++;
      persist(true);
      feedback.textContent = 'Lần chấm gần nhất: ' + score + '%';
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      checkButton.disabled = false;
    }
  };
  checkButton.addEventListener('click', check);
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.repeat) return;
    event.preventDefault();
    check();
  });
}
function persist(immediate = false) {
  if (!hydrated) return;
  stateDirty = true;
  clearTimeout(saveTimer);
  if (online) {
    if (immediate) recordOnline();
    else saveTimer = setTimeout(recordOnline, 350);
    return;
  }
  saveRevision++;
  saveTimer = setTimeout(() => {
    const body = JSON.stringify(state), revision = saveRevision;
    saveQueue = saveQueue.catch(() => {}).then(() => api('/api/state', { method: 'PUT', body })).then(() => {
      if (revision === saveRevision) stateDirty = false;
    }).catch(error => toast('Chưa lưu được tiến độ: ' + error.message, true));
  }, 350);
}
const lp=(l=current)=>state.progress[l?.id]||{index:0,answers:{}};
function answer() {const p=state.progress[current.id]??={index:0,answers:{}};const a=p.answers[index]??={text:'',checks:0,hints:0,revealed:false};if(a.checkedText===undefined&&a.checks&&a.score===100&&compare(current.segments[index].text,a.text).score===100)a.checkedText=a.text;return a;}
const practiced = lesson => {
  const answers = lp(lesson).answers;
  if (online?.isWholeLesson(lesson)) return Number(!!answers.whole?.checks);
  return Object.entries(answers).filter(([key, answer]) => key !== 'whole' && (answer.checks || answer.revealed)).length;
};
function stats(){const answers=Object.values(state.progress).flatMap(p=>Object.values(p.answers||{})).filter(a=>a.checks);return {count:answers.length,average:answers.length?Math.round(answers.reduce((s,a)=>s+(a.firstScore||0),0)/answers.length):0,complete:library.filter(l=>practiced(l)>=(online?.isWholeLesson(l)?1:l.segments.length)).length,minutes:Math.floor(Object.values(state.days).reduce((s,d)=>s+(d.seconds||0),0)/60)};}
function today(){return state.days[dayKey()]??={seconds:0,checks:0};}
function streak(){let n=0,date=new Date();if(!(state.days[dayKey(date)]?.seconds))date.setDate(date.getDate()-1);for(let i=0;i<365;i++){if(!(state.days[dayKey(date)]?.seconds))break;n++;date.setDate(date.getDate()-1);}return n;}

function shell(content) {
  vocabularyLibraryMount?.destroy();
  vocabularyLibraryMount = null;
  embeddedMedia?.destroy();
  embeddedMedia = null;
  const labels = {
    home: ['home', 'Tổng quan'],
    library: ['library', 'Thư viện bài nghe'],
    practice: ['headphones', 'Luyện dictation'],
    words: ['book', 'Học từ vựng'],
    progress: ['chart', 'Tiến độ của tôi'],
    settings: ['settings', 'Cài đặt'],
  };
  const navButton = id => {
    const [symbol, label] = labels[id];
    return `<button data-nav="${id}"${page === id ? ' class="active" aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span></button>`;
  };
  const storageLabel = online?.storageLabel ||
    (storage.mode === 'supabase' ? 'Cloud · Supabase' : storage.mode === 'local' ? 'Lưu trên máy' : 'Chưa xác định lưu trữ');
  const minutes = Math.floor((state.days[dayKey()]?.seconds || 0) / 60);
  const goal = Math.min(100, minutes / state.settings.goal * 100);

  $('#app').innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="site-sidebar">
        <button class="brand" data-nav="home" aria-label="Dicta, về tổng quan">
          <span class="brand-mark">${icon('wave')}</span><span class="brand-type">dicta<span>.</span></span>
        </button>
        <nav class="nav" aria-label="Điều hướng chính">
          <p class="nav-label">Luyện tập</p>
          ${['home','library','practice','words','progress'].map(navButton).join('')}
          <p class="nav-label">Tuỳ chỉnh</p>
          ${navButton('settings')}
          <button data-action="help">${icon('help')}<span>Cách luyện hiệu quả</span></button>
        </nav>
        ${page === 'home' ? '' : `
          <div class="sidebar-goal">
            <div class="goal-top"><span>Mục tiêu hôm nay</span><span id="goal-minutes">${minutes} / ${state.settings.goal} phút</span></div>
            <div class="bar"><span id="goal-bar" style="width:${goal}%"></span></div>
          </div>`}
        <div class="sidebar-foot">
          <div class="avatar" aria-hidden="true">D</div>
          <div>Không gian cá nhân<small>${e(storageLabel)}</small></div>
        </div>
      </aside>
      <button class="menu-scrim" data-action="menu" aria-label="Đóng menu"></button>
      <main class="main">
        <header class="topbar">
          <div class="topbar-start">
            <button class="mobile-menu icon-btn" data-action="menu" aria-label="Mở menu" aria-controls="site-sidebar" aria-expanded="false">${icon('menu')}</button>
            <span class="breadcrumb">${labels[page][1]}</span>
          </div>
          <div class="top-tools">
            <span class="top-streak">${icon('flame')}<span>${streak()} ngày liên tiếp</span></span>
            ${online ? `<button class="btn secondary account-button" data-action="online-account">${icon('users')}${e(online.accountLabel)}</button>` : ''}
          </div>
        </header>
        <div class="content">${online ? `<div id="online-status">${online.bannerHTML()}</div>` : ''}${content}</div>
      </main>
    </div>`;
}

function statStrip() {
  const totals = stats();
  return `<div class="stat-strip" aria-label="Thống kê luyện tập">
    <div class="stat-item"><div class="stat-icon">${icon('clock')}</div><div>
      <div class="stat-desc">Thời gian luyện</div><div class="stat-value">${totals.minutes}<small>phút</small></div>
    </div></div>
    <div class="stat-item"><div class="stat-icon">${icon('check')}</div><div>
      <div class="stat-desc">Câu đã kiểm tra</div><div class="stat-value">${totals.count}<small>câu</small></div>
    </div></div>
    <div class="stat-item"><div class="stat-icon">${icon('target')}</div><div>
      <div class="stat-desc">Chính xác lần đầu</div><div class="stat-value">${totals.count ? totals.average : '—'}<small>${totals.count ? '%' : ''}</small></div>
    </div></div>
  </div>`;
}

function dashboardHero() {
  const resumedLesson = library.find(lesson => lesson.id === state.lastLesson);
  const featuredLesson = resumedLesson || library[0];
  const minutes = Math.floor((state.days[dayKey()]?.seconds || 0) / 60);
  const goal = state.settings.goal;
  const percent = Math.min(100, Math.round(minutes * 100 / goal));
  return `<div class="studio-overview">
    <section class="studio-hero">
      <div class="studio-hero-copy">
        <p class="studio-hero-label">${icon('headphones')} TOEIC LISTENING</p>
        <h1>Luyện nghe.<br><span>Chép từng câu.</span></h1>
        <p>Luyện nghe chép chính tả theo chủ đề TOEIC, từng bước tiến tới 900+.</p>
        <div class="studio-hero-actions">
          ${featuredLesson ? `<button class="btn studio-start" data-lesson="${e(featuredLesson.id)}">${icon('play')}${resumedLesson ? 'Tiếp tục luyện' : 'Bắt đầu luyện'}</button>` : ''}
          <button class="btn studio-library-link" data-nav="library">Xem thư viện</button>
        </div>
      </div>
    </section>
    <section class="today-panel" aria-labelledby="today-heading">
      <div class="today-heading"><span class="today-icon">${icon('target')}</span><h2 id="today-heading">Mục tiêu hôm nay</h2></div>
      <div class="today-ring" style="--goal-percent:${percent}%" role="img" aria-label="${minutes} trên ${goal} phút luyện nghe">
        <div><strong>${minutes}</strong><span id="goal-minutes">/ ${goal} phút</span></div>
      </div>
      <button class="text-btn" data-nav="progress">Xem tiến độ</button>
    </section>
  </div>`;
}

function card(lesson) {
  const [symbol, color] = scene[lesson.topic] || ['headphones', 'lavender'];
  const done = practiced(lesson);
  const whole = online?.isWholeLesson(lesson);
  const total = whole ? 1 : lesson.segments.length;
  const duration = lesson.duration || lesson.segments.at(-1)?.end;
  return `<button class="lesson-card" data-lesson="${e(lesson.id)}" aria-label="Luyện ${e(lesson.title)}">
    <div class="card-art tone-${color}">
      <span class="art-lines" aria-hidden="true"></span>
      ${icon(symbol, 'scene-icon')}
      <span class="part-label">${lesson.custom ? 'Bài cá nhân' : 'Part ' + lesson.part}</span>
      ${Number.isFinite(duration) && duration > 0 ? `<span class="duration">${icon('clock')}${ft(duration)}</span>` : ''}
    </div>
    <div class="card-body">
      <div class="card-title-row">
        <div><div class="topic">${e(lesson.topic)}</div><h3>${e(lesson.title)}</h3></div>
        <span class="art-play" aria-hidden="true">${icon('play')}</span>
      </div>
      ${lesson.description ? `<p>${e(lesson.description)}</p>` : ''}
      <div class="card-foot"><span>${whole ? (done ? 'Cả bài · Đã luyện' : 'Cả bài') : total + ' câu' + (done ? ' · ' + done + ' đã luyện' : '')}</span><span class="level">${lesson.level === 'Advanced' ? 'Nâng cao' : 'Trung cấp'}</span></div>
    </div>
    ${done ? `<div class="card-progress" aria-hidden="true"><span style="width:${done / total * 100}%"></span></div>` : ''}
  </button>`;
}
function filterCards(){return library.filter(l=>(filter==='all'||(filter==='mine'?l.custom:filter==='review'?Object.values(lp(l).answers).some(a=>a.checks&&a.score<90):l.topic===filter))&&(partFilter==='all'||l.part===partFilter)&&(levelFilter==='all'||l.level===levelFilter)&&(!query||`${l.title} ${l.topic}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))));}

function cardsHTML(home = false) {
  const matching = filterCards();
  if (matching.length) return matching.slice(0, home ? 6 : 1000).map(card).join('');
  return `<div class="empty">${icon('search')}<h3>Chưa tìm thấy bài nghe</h3><p>Thử từ khoá hoặc bộ lọc khác.</p></div>`;
}

function libraryView(home = false) {
  const topics = ['Văn phòng', 'Du lịch', 'Khách sạn'];
  const chips = [['all','Tất cả'], ...topics.map(topic => [topic, topic]), ['mine','Bài của tôi'], ['review','Cần ôn lại']];
  const moreTopics = [...new Set(library.map(lesson => lesson.topic))].filter(topic => !topics.includes(topic));
  const title = home ? '<h2 id="library-heading">Khám phá bài nghe</h2>' : '<h1 id="library-heading">Thư viện bài nghe</h1>';
  shell(`
    ${home ? dashboardHero() + statStrip() : ''}
    <section class="library-section" aria-labelledby="library-heading">
      <div class="section-head library-heading">
        <div>${title}<p>${library.length} bài nghe theo chủ đề TOEIC</p></div>
        <button class="btn primary" data-action="import">${icon('plus')}Thêm bài nghe</button>
        ${home ? '<button class="btn secondary library-all" data-nav="library">Xem tất cả</button>' : ''}
      </div>
      <div class="library-controls">
        <div class="search">
          ${icon('search')}<input id="search" type="search" placeholder="Tìm bài nghe, chủ đề…" aria-label="Tìm bài nghe" value="${e(query)}">
        </div>
        <div class="filters" role="group" aria-label="Lọc bài nghe">
          ${chips.map(([id, name]) => `<button data-filter="${id}" class="chip ${filter === id ? 'active' : ''}" aria-pressed="${filter === id}">${name}</button>`).join('')}
          <select id="topic-filter" class="filter-select" aria-label="Các chủ đề khác">
            <option value="">Chủ đề khác</option>
            ${moreTopics.map(topic => `<option value="${e(topic)}" ${filter === topic ? 'selected' : ''}>${e(topic)}</option>`).join('')}
          </select>
          <select id="part-filter" class="filter-select" aria-label="Lọc theo phần TOEIC">
            <option value="all">Tất cả Part</option>
            ${[1,2,3,4].map(n => `<option value="${n}" ${partFilter === String(n) ? 'selected' : ''}>Part ${n}</option>`).join('')}
          </select>
          <select id="level-filter" class="filter-select" aria-label="Độ khó">
            <option value="all">Mọi độ khó</option>
            <option value="Advanced" ${levelFilter === 'Advanced' ? 'selected' : ''}>Nâng cao</option>
            <option value="Intermediate" ${levelFilter === 'Intermediate' ? 'selected' : ''}>Trung cấp</option>
          </select>
        </div>
      </div>
      <div class="cards" id="lesson-cards">${cardsHTML(home)}</div>
    </section>
    <div class="footnote"><span>Bài mẫu tự biên soạn · Luyện kỹ năng theo chủ đề TOEIC</span><button class="text-btn" data-action="help">${icon('help')}Cách luyện hiệu quả</button></div>`);
}
function go(target){if(online&&target==='practice')return openLesson(current?.id||state.lastLesson||library[0]?.id);lessonSelection++;stop();$('.shell')?.classList.remove('menu-open');page=target;if(target==='practice'){current??=library.find(l=>l.id===state.lastLesson)||library[0];index=Math.min(lp().index||0,current.segments.length-1);practiceView();}else if(target==='home'||target==='library')libraryView(target==='home');else if(target==='words')wordsView();else if(target==='progress')progressView();else settingsView();window.scrollTo({top:0});}
async function openLesson(id){
  const selection=++lessonSelection;
  const lesson=library.find(l=>l.id===id);
  if(!lesson)return;
  stop();
  if(online&&lesson.deleting){current=lesson;confirmDeleteLesson(lesson);return;}
  if(online){
    try{lesson.media=await online.prepareMedia(lesson);}
    catch(error){if(selection===lessonSelection)toast(error.message,true);return;}
    if(selection!==lessonSelection)return;
  }
  ab=null;current=lesson;index=Math.min(lp().index||0,current.segments.length-1);state.lastLesson=id;reviewMode=false;reviewIndices=null;page='practice';persist();practiceView();window.scrollTo({top:0});}
function practiceView(){if(online?.isWholeLesson(current))return wholePracticeView(current);player?.stop();player=null;const l=current,s=l.segments[index],a=answer(),done=practiced(l),total=l.segments.length;const complete=done===total;
shell(`<div class="practice-head"><div class="row between"><button class="text-btn" data-nav="library">${icon('back')}Về thư viện</button><div class="row">${online&&l.custom?`<button class="text-btn" data-action="edit-timing">Sửa mốc nghe</button>`:`<button class="text-btn" data-action="edit-lesson">${icon('edit')}Sửa transcript</button>`}${l.custom?`<button class="icon-btn" data-action="delete-lesson" aria-label="Xóa bài này">${icon('trash')}</button>`:''}</div></div><div class="eyebrow" style="margin:23px 0 0">${e(l.topic)} &nbsp; / &nbsp; PART ${l.part} &nbsp; / &nbsp; ${l.level==='Advanced'?'NÂNG CAO':'TRUNG CẤP'}</div><h1>${e(l.title)}</h1><p>${e(l.source)}</p></div>${complete?`<div class="training-complete"><h2>${icon('check')} Bạn đã luyện hết bài này!</h2><p>Tiếp tục ôn các câu chưa chắc hoặc thử shadowing: nghe và nhắc lại ngay sau người nói.</p><div class="row wrap"><button class="btn soft" data-action="review-hard">Ôn câu chưa chắc</button><button class="btn secondary" data-action="restart">Luyện lại từ đầu</button></div></div>`:''}<div class="practice-grid"><div class="panel practice-work"><div class="video-stage ${l.kind === 'youtube' || (l.custom && l.kind === 'video') ? 'stage-video' : 'stage-listening'}" id="stage">${l.kind==='youtube'?'<div class="youtube-player"><div id="sentence-youtube"></div></div>':l.kind==='video'?`<video id="media" preload="metadata" playsinline src="${e(l.media)}"></video>`:`<audio id="media" preload="metadata" src="${e(l.media)}"></audio>`}${l.kind!=='youtube'&&(!l.custom||l.kind!=='video')?`<div class="stage-overlay" aria-hidden="true"><div class="stage-wave">${Array.from({length:30},(_,i)=>`<span style="--h:${10+Math.sin(i*.83)**2*27}px;--d:${i*.06}s"></span>`).join('')}</div></div>`:''}<div class="stage-tag">${l.kind==='video'?'VIDEO':'AUDIO'} &nbsp;·&nbsp; CÂU ${index+1} / ${total}</div></div><div class="player"><div class="seek-row"><span id="current-time">${ft(s.start)}</span><input id="seek" aria-label="Vị trí phát trong câu" type="range" min="${s.start}" max="${s.end}" value="${s.start}" step=".05"><span id="end-time">${ft(s.end)}</span></div><div class="player-controls"><button class="icon-btn" data-action="prev" ${index===0?'disabled':''} aria-label="Câu trước">${icon('back')}</button><button class="icon-btn" data-action="replay" aria-label="Nghe lại câu">${icon('repeat')}</button><button class="play-btn" id="play" data-action="play" aria-label="Phát câu hiện tại">${icon('play')}</button><button class="icon-btn" data-action="next" ${index===total-1?'disabled':''} aria-label="Câu tiếp theo">${icon('next')}</button><span class="small muted" id="play-count" style="position:absolute;right:0"></span></div><div class="player-meta"><label>Tốc độ <select id="speed" class="mini-select">${[.6,.75,.85,1,1.1,1.25].map(n=>`<option value="${n}" ${n===+state.settings.speed?'selected':''}>${n}×</option>`).join('')}</select></label><label>Lặp <select id="repeat" class="mini-select">${[...new Set([1,2,3,5,0,+state.settings.repeat])].map(n=>`<option value="${n}" ${n===+state.settings.repeat?'selected':''}>${n||'∞'} lần</option>`).join('')}</select></label><label>Nghỉ <select id="gap" class="mini-select">${[...new Set([0,.5,1,2,3,5,+state.settings.gap])].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${n===+state.settings.gap?'selected':''}>${n}s</option>`).join('')}</select></label><button class="text-btn" data-action="full-listen">Nghe cả bài</button><button class="text-btn" data-action="ab-toggle">Cắt đoạn A–B</button><button class="text-btn" data-action="playback-settings">${icon('settings')}Cài đặt nghe</button></div><div class="segment-info" id="segment-info"></div><div id="ab-controls" hidden class="ab-row"><label>A <input id="ab-a" type="number" step=".1" min="0" value="${s.start}"></label><label>B <input id="ab-b" type="number" step=".1" min="0" value="${s.end}"></label><button class="btn tiny secondary" data-action="mark-a">A = vị trí nghe</button><button class="btn tiny secondary" data-action="mark-b">B = vị trí nghe</button><button class="btn tiny soft" data-action="ab-apply">Lưu đoạn & nghe</button><button class="text-btn" data-action="ab-reset">Mốc transcript</button></div></div><div class="dictation"><div class="row between"><label for="answer">${reviewMode?'Ôn lại · ':''}Nghe và viết những gì bạn nghe được</label><span class="small muted">Câu ${String(index+1).padStart(2,'0')}</span></div><textarea id="answer" maxlength="20000" placeholder="Bấm phát, tập trung lắng nghe, rồi gõ câu trả lời ở đây…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${e(a.text)}</textarea><div class="input-meta"><span id="word-count">${tokens(a.text).length} từ đã viết</span><span id="enter-hint">Tự lưu · Enter để kiểm tra</span></div><div class="dictation-actions"><div class="row"><button class="btn secondary tiny" data-action="hint">Gợi ý chữ đầu</button><button class="text-btn" data-action="reveal">Hiện đáp án</button></div><div class="row"><button id="advance-action" class="btn secondary" data-action="next" hidden>Câu tiếp theo ${icon('next')}</button><button id="primary-action" class="btn primary" data-action="check">Kiểm tra ${icon('check')}</button></div></div><div id="hint-box"></div><div id="feedback"></div></div></div><div><div class="panel panel-pad right-panel"><div class="row between"><h3>Hành trình bài nghe</h3><span class="small muted" id="done-count">${done}/${total}</span></div><div class="bar" style="margin-bottom:20px"><span id="done-progress" style="width:${done/total*100}%"></span></div><div class="sentence-list">${l.segments.map((s,i)=>{const b=lp().answers[i];return `<button class="sentence-btn ${i===index?'active':''}" data-sentence="${i}"><span class="sentence-number">${String(i+1).padStart(2,'0')}</span><span class="sentence-copy">Câu ${i+1}<small>${ft(s.start)} – ${ft(s.end)}</small></span>${b?.checks?`<span class="check-dot">${b.score}%</span>`:b?.revealed?'<span class="muted small">Đã xem</span>':''}</button>`;}).join('')}</div><div class="row wrap" style="margin-top:18px"><button class="text-btn" data-action="review-hard">${icon('repeat')}Ôn câu khó</button><button class="text-btn" data-action="export-srt">${icon('download')}SRT</button></div></div><div class="practice-tip"><div class="eyebrow">GỢI Ý LUYỆN NGHE</div><p>Chú ý từ nối, mạo từ và đuôi số nhiều. Nghe cả câu trước, rồi mới chia nhỏ đoạn khó.</p></div>${shortcutHTML(state.settings.shortcuts)}${l.youtubeId&&l.kind!=='youtube'?`<div class="notice">Luyện với âm thanh đã lấy từ video.<br><a href="https://www.youtube.com/watch?v=${l.youtubeId}" target="_blank" rel="noopener">Xem video gốc trên YouTube ↗</a></div>`:''}</div></div><div class="footer-controls"><span>Bỏ qua viết hoa và dấu câu · Chấp nhận một số dạng viết tắt thông dụng</span><button class="text-btn" data-action="save-word">${icon('book')}Lưu từ / cụm từ</button></div>`);
  const media=l.kind==='youtube'?(embeddedMedia=online.mountYouTube($('#sentence-youtube'),l.youtubeId)):$('#media');player=new SegmentPlayer(media,{onState:playbackStatus});refreshBounds();media.addEventListener('loadedmetadata',refreshBounds);media.playbackRate=+state.settings.speed;media.addEventListener('error',()=>{if(l.kind==='youtube'){player?.stop();return;}toast('Không mở được media. Thử đổi file sang MP3 hoặc MP4 (H.264/AAC).',true);});media.addEventListener('timeupdate',()=>{if($('#seek')){$('#seek').value=media.currentTime;$('#current-time').textContent=ft(media.currentTime);}});media.addEventListener('pause',()=>setPlaying(false));media.addEventListener('play',()=>setPlaying(true));if(a.hints)showHint(false);if(a.checks||a.revealed)showFeedback();
}
function setPlaying(value){playing=value;$('#play')?.setAttribute('aria-label',value?'Tạm dừng':'Phát câu hiện tại');if($('#play'))$('#play').innerHTML=icon(value?'pause':'play');$('#stage')?.classList.toggle('playing',value);}
function stop(){player?.stop();playbackMedia()?.pause();setPlaying(false);}
function playbackStatus(event){const label=$('#play-count');if(!label)return;if(event.state==='error'){toast(event.error.message,true);return;}if(event.state==='idle'){label.textContent='';setPlaying(false);return;}label.textContent=event.state==='gap'?`Nghỉ ${event.remaining.toFixed(1)}s · ${event.pass}/${event.total||'∞'}`:event.state==='done'?`Đã nghe ${event.pass} lượt`:`Lượt ${event.pass}/${event.total||'∞'}`;if(event.state==='gap'){$('#play').innerHTML=icon('pause');$('#play').setAttribute('aria-label','Dừng vòng lặp');}}
function refreshBounds(){if(!current||!playbackMedia())return;const range=ab||answer().range;const bounds=segmentBounds(current.segments[index],playbackMedia().duration,state.settings,range);$('#seek').min=bounds.start;$('#seek').max=bounds.end;$('#end-time').textContent=ft(bounds.end);$('#ab-a').value=bounds.start.toFixed(2);$('#ab-b').value=bounds.end.toFixed(2);$('#segment-info').textContent=`Đoạn nghe: ${bounds.start.toFixed(2)} – ${bounds.end.toFixed(2)} giây${range?' · Mốc riêng đã lưu':' · Có đệm đầu/cuối câu'}`;return bounds;}
async function playSegment(resume=false){if(!player)return;const media=playbackMedia();if(media?.ready)try{await media.ready;}catch{return;}if(player?.media!==media)return;const bounds=refreshBounds();await player.play({...bounds,repeats:+state.settings.repeat,gap:+state.settings.gap,speed:+state.settings.speed,resume});}
function switchSentence(i){if(i<0||i>=current.segments.length)return;stop();ab=null;index=i;const p=state.progress[current.id]??={answers:{}};p.index=i;persist();practiceView();$('#answer').focus({preventScroll:true});if(state.settings.autoPlay)playSegment();}
function nextSentence(){if(reviewMode&&reviewIndices){const next=reviewIndices.find(i=>i>index);if(next!==undefined)switchSentence(next);else{toast('Đã đi hết các câu trong lượt ôn.');reviewMode=false;}}else if(index===current.segments.length-1){stop();practiceView();toast('Đã đến cuối bài. Bạn có thể ôn câu khó hoặc chọn bài mới.');}else switchSentence(index+1);}
function showHint(add=true){const a=answer();if(add){a.hints++;touchDraft(a);persist();}$('#hint-box').innerHTML=`<div class="hint-box">${tokens(current.segments[index].text).map(t=>e(t[0])+'_'.repeat(Math.max(1,t.length-1))).join(' &nbsp; ')}<div class="small" style="letter-spacing:0;margin-top:6px">Đã dùng hỗ trợ. Bản ghi luyện tập sẽ đánh dấu lần này.</div></div>`;}
function showFeedback(){const a=answer(),seg=current.segments[index],result=compare(seg.text,a.text);$('#feedback').innerHTML=`<div class="feedback"><div class="row between"><h3>${a.checks?`${result.score>=90?'Rất tốt!':result.score>=60?'Bạn đang tiến gần hơn.':'Nghe lại một lần nữa nhé.'} &nbsp; ${result.score}%`:'Đáp án tham khảo'}</h3><span class="small muted">${a.revealed||a.hints?'Có hỗ trợ':a.checks+' lần kiểm tra'}</span></div>${a.checks?`<div class="diff">${result.diff.map(d=>d.type==='correct'?`<span class="correct">${e(d.expected)}</span>`:d.type==='extra'?`<span class="extra" title="Từ thừa">${e(d.actual)}</span>`:`<span class="${d.type}" title="${d.type==='missing'?'Từ thiếu':'Từ cần sửa'}">${e(d.expected)}${d.type==='replace'?`<small>${e(d.actual)}</small>`:''}</span>`).join('')}</div><div class="small muted" style="margin-top:10px">Xanh: đúng · Đỏ: cần sửa / thiếu · Gạch ngang: thừa</div>`:''}<div class="reference"><b>${e(seg.text)}</b></div><div id="language-panel" aria-live="polite"></div><div class="row between" style="margin-top:14px"><button class="text-btn" data-action="save-word">${icon('book')}Lưu từ / cụm từ</button><button class="btn soft tiny" data-action="next">${index===current.segments.length-1?'Hoàn thành':'Câu tiếp theo'} ${icon('next')}</button></div></div>`;updatePrimaryAction();loadLanguage();}
async function loadLanguage(){const lessonId=current.id,at=index,seg=current.segments[index],target=$('#language-panel');if(!target)return;if(online){target.innerHTML=seg.translation?`<div class="translation-block"><div class="eyebrow">NGHĨA TIẾNG VIỆT</div><p class="translated-text">${e(seg.translation)}</p></div>`:'';return;}target.innerHTML=`${seg.translation?`<div class="translation-block"><div class="eyebrow">NGHĨA TIẾNG VIỆT</div><p class="translated-text">${e(seg.translation)}</p></div>`:''}<p class="small muted">Đang dịch và nhận diện cụm từ trên máy…</p>`;try{let request=languageCache.get(seg.text);if(!request){request=api('/api/language',{method:'POST',body:JSON.stringify({text:seg.text})});languageCache.set(seg.text,request);}const result=await request;if(page==='practice'&&current.id===lessonId&&index===at&&$('#language-panel'))$('#language-panel').innerHTML=languageHTML(result,seg.translation);}catch(error){languageCache.delete(seg.text);if(page==='practice'&&current.id===lessonId&&index===at&&$('#language-panel'))$('#language-panel').innerHTML=`${seg.translation?`<p class="translation">${e(seg.translation)}</p>`:''}<p class="small error-text">${e(error.message)}</p><button class="text-btn" data-action="retry-language">Thử dịch lại</button>`;}}
function playbackSettings(){stop();modal('Cài đặt nghe & phím tắt',playbackForm(state.settings,state.settings.shortcuts));}
function savePlayback(){const repeat=+$('#pb-repeat').value,gap=+$('#pb-gap').value,leadIn=+$('#pb-lead').value,tailOut=+$('#pb-tail').value;const keys=Object.fromEntries($$('[data-hotkey]').map(el=>[el.dataset.hotkey,el.dataset.combo]));if(!Number.isInteger(repeat)||repeat<0||repeat>20||!Number.isFinite(gap)||gap<0||gap>15||!Number.isFinite(leadIn)||leadIn<0||leadIn>2||!Number.isFinite(tailOut)||tailOut<0||tailOut>2){$('#playback-error').textContent='Lặp: 0–20; nghỉ: 0–15 giây; đệm đầu/cuối: 0–2 giây.';return;}if(new Set(Object.values(keys)).size!==Object.keys(keys).length||Object.values(keys).some(k=>!validShortcut(k))){$('#playback-error').textContent='Phím tắt cần hợp lệ, khác nhau và có Ctrl/Alt/Meta.';return;}Object.assign(state.settings,{repeat,gap,leadIn,tailOut,stopOnCheck:$('#pb-stop-check').checked,autoPlay:$('#pb-auto-play').checked,shortcuts:keys});persist();dialog.close();if(page==='practice')practiceView();else if(page==='settings')settingsView();toast('Đã lưu cài đặt nghe và phím tắt.');}
function updatePrimaryAction(){const a=answer(),ready=submissionAction(a)==='next',correct=ready&&a.score===100,last=index===current.segments.length-1,primary=$('#primary-action'),next=$('#advance-action');if(!primary)return;primary.dataset.action=correct?'next':'check';primary.innerHTML=correct?`${last?'Hoàn thành':'Câu tiếp theo'} ${icon('next')}`:`${a.checks?'Kiểm tra lại':'Kiểm tra'} ${icon('check')}`;next.hidden=!ready||correct;next.innerHTML=`${last?'Hoàn thành':'Câu tiếp theo'} ${icon('next')}`;$('#enter-hint').textContent=ready?`Enter lần nữa để ${last?'hoàn thành':'sang câu'} · sửa để chấm lại`:'Tự lưu · Enter để kiểm tra';}
function submitAnswer(){if(submissionAction(answer(),$('#answer').value)==='next')nextSentence();else checkAnswer();}
function checkAnswer(){if(state.settings.stopOnCheck)stop();const a=answer();a.text=$('#answer').value;if(!tokens(a.text).length)return toast('Hãy viết câu bạn nghe được trước khi kiểm tra.');const r=compare(current.segments[index].text,a.text);if(!a.checks){a.firstScore=r.score;a.firstAssisted=!!(a.hints||a.revealed);}a.checks++;a.score=r.score;a.checkedText=a.text;if(online){a.gradedAt=Math.max(Date.now(),(a.gradedAt||0)+1);a.editedAt=a.gradedAt;}today().checks++;persist(true);showFeedback();updateSentenceBadges();if(state.settings.autoNext&&r.score===100&&index<current.segments.length-1){const checkedIndex=index,checkedLesson=current.id;setTimeout(()=>{if(page==='practice'&&current.id===checkedLesson&&index===checkedIndex&&submissionAction(answer())==='next'&&answer().score===100)nextSentence();},1400);}}
function updateSentenceBadges(){if($('#done-count'))$('#done-count').textContent=practiced(current)+'/'+current.segments.length;if($('#done-progress'))$('#done-progress').style.width=practiced(current)/current.segments.length*100+'%';const b=$(`[data-sentence="${index}"]`);if(b){b.querySelector('.check-dot')?.remove();b.insertAdjacentHTML('beforeend',`<span class="check-dot">${answer().score??'Đã xem'}${answer().score!==undefined?'%':''}</span>`);}}
function reviewHard(){const ids=current.segments.map((_,i)=>i).filter(i=>{const a=lp().answers[i];return a&&(a.revealed||a.hints||a.checks&&a.score<90);});if(!ids.length)return toast('Chưa có câu cần ôn. Hãy luyện và kiểm tra vài câu trước.');reviewMode=true;reviewIndices=ids;switchSentence(ids[0]);toast('Lượt ôn gồm '+ids.length+' câu chưa chắc.');}

const vocabularyFilters = { tab: 'notebook', query: '', type: 'all', openDeck: 'office', limit: 80 };
let reviewDialog;

function scopedLibraryActions(owner) {
  const guard = action => (...args) => {
    if (!owner || online.libraryOwner() !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
    return action(...args);
  };
  const { readContext, readPage, findDuplicates, readCard } = online.vocabularyLibrary;
  return {
    readContext: guard(readContext), readPage: guard(readPage), findDuplicates: guard(findDuplicates),
    readCard: guard(readCard), commit: guard(online.commitVocabulary),
  };
}

function wordsView() {
  if (online?.usesPagedVocabulary()) {
    shell('<section id="vocabulary-library-host"><p role="status">Đang mở bộ từ…</p></section>');
    const host = $('#vocabulary-library-host');
    const owner = online.libraryOwner();
    void import('./vocabulary-library-ui.js').then(({ mountVocabularyLibrary }) => {
      if (!host.isConnected || online.libraryOwner() !== owner) return;
      vocabularyLibraryMount = mountVocabularyLibrary(host, {
        ...scopedLibraryActions(owner),
        openImport: options => openVocabularyBulk(options),
        openTemplates: options => openVocabularyBulk({ ...options, starter: true }),
        exportLibrary,
        openReview: openVocabularyReview,
      });
    }).catch(error => { if (host.isConnected) host.textContent = error.message; });
    return;
  }
  const status = online?.vocabularyStatus();
  if (status === 'error') {
    shell('<div class="empty vocab-empty" role="status"><h1>Chưa tải được từ vựng</h1><p>Hãy kiểm tra kết nối và thử tải lại sổ tay.</p><button class="btn primary" data-action="retry-online">Thử lại</button></div>');
    return;
  }
  const notice = status === 'rollback' ? '<p class="notice">Sổ tay đang hiển thị bản sao chỉ đọc.</p>' : '';
  shell(notice + vocabularyPage(visibleVocabulary(state.words), vocabularyFilters, icon));
  if (online && !online.libraryOwner()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn secondary';
    button.textContent = 'Nhập từ vựng';
    button.addEventListener('click', () => openVocabularyBulk().catch(error => toast(error.message, true)));
    $('.vocab-toolbar')?.append(button);
  }
}

async function openVocabularyBulk({ deckId = null, starter = false } = {}) {
  const owner = online.libraryOwner();
  const { showVocabularyBulk } = await import('./vocabulary-bulk-ui.js');
  if (online.libraryOwner() !== owner) return;
  showVocabularyBulk({
    owner, services: online.vocabularyLibrary, commit: online.commitVocabulary,
    currentOwner: online.libraryOwner,
    deckId, starter, guestWords: () => state.words,
    saveGuest: words => saveVocabularyWords(words),
    signIn: () => online.showAccount(),
    onSaved() {
      if (vocabularyLibraryMount) vocabularyLibraryMount.refresh();
      else if (page === 'words') wordsView();
    },
  });
}

async function exportLibrary({ deckId, format, includeSchedule }) {
  try {
    const [{ exportVocabularyJson, exportVocabularyCsv }, { backup, hasLocalChanges }] = await Promise.all([
      import('./vocabulary-io.js'), online.exportVocabulary(),
    ]);
    const { cards, decks, memberships } = libraryFromBackup(backup);
    const csv = format === 'csv';
    const generate = csv ? exportVocabularyCsv : exportVocabularyJson;
    download('dicta-tu-vung-' + dayKey() + (csv ? '.csv' : '.json'),
      generate(cards, decks, memberships, { deckId, includeSchedule }),
      csv ? 'text/csv;charset=utf-8' : 'application/json');
    if (hasLocalChanges) toast('File chứa dữ liệu trên máy chủ. Thiết bị còn thay đổi chờ đồng bộ.');
  } catch (error) { toast(error.message, true); }
}

function refreshNotebook() {
  const notebook = $('#vocab-notebook');
  if (notebook) notebook.innerHTML = notebookEntries(visibleVocabulary(state.words),
    vocabularyFilters.query, vocabularyFilters.type, icon, vocabularyFilters.limit);
}

function saveVocabularyWords(words) {
  try {
    if (online && !online.libraryOwner()) assertGuestVocabularyLimit(state.words, words);
    if (online) state.words = online.recordVocabulary({ ...state, words });
    else {
      state.words = words;
      persist(true);
    }
    return true;
  } catch (error) {
    $('#vocab-form-error')?.replaceChildren(error.message);
    toast('Lưu từ vựng thất bại. ' + error.message, true);
    return false;
  }
}

function deleteVocabularyWord(id) {
  const entry = state.words.find(item => item.id === id && !item.deletedAt);
  if (!entry || !saveVocabularyWords(state.words.map(item => item === entry ? setDeleted(item, true) : item))) return;
  wordsView();
  $('#vocab-query')?.focus();
  const notice = document.createElement('div');
  notice.className = 'toast vocab-undo';
  notice.setAttribute('role', 'status');
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'btn secondary tiny';
  undo.textContent = 'Hoàn tác';
  notice.append('Đã ẩn thẻ khỏi sổ tay. ', undo);
  $('#toasts').append(notice);
  undo.focus();
  const expiry = setTimeout(() => {
    if (document.activeElement === undo) $('#vocab-query')?.focus();
    notice.remove();
  }, 8000);
  undo.addEventListener('click', () => {
    const words = state.words.map(item => item.id === id && item.deletedAt ? setDeleted(item, false) : item);
    if (!saveVocabularyWords(words)) return;
    clearTimeout(expiry);
    notice.remove();
    if (page === 'words') {
      wordsView();
      $('#vocab-query')?.focus();
    }
  });
}
function progressView(){const s=stats();const dates=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(6-i));return dayKey(d);});const max=Math.max(60,...dates.map(d=>state.days[d]?.seconds||0));shell(`<div class="hero"><div><div class="eyebrow">SMALL STEPS. VISIBLE PROGRESS.</div><h1>Mỗi lần nghe,<br><span>đều được ghi nhận.</span></h1><p>Tiến bộ đến từ những phiên tập trung đều đặn.</p></div><button class="btn secondary" data-action="export-state">${icon('download')}Sao lưu tiến độ</button></div>${statStrip()}<div class="progress-grid"><div class="panel panel-pad"><div class="section-head"><h3 style="margin:0">Nhịp học 7 ngày qua</h3><span class="small muted">Phút nghe thực tế</span></div><div class="chart">${dates.map(d=>{const n=state.days[d]?.seconds||0;return `<div class="chart-col"><b>${(n/60).toFixed(1)}</b><div class="column" style="height:${n/max*100}%"></div><small>${d.slice(8)}/${d.slice(5,7)}</small></div>`;}).join('')}</div></div><div class="panel panel-pad"><div class="eyebrow">YOUR NEXT CHAPTER</div><div class="score-big">900<small>+</small></div><p class="muted small" style="margin-top:15px">Mục tiêu TOEIC tổng điểm bạn hướng đến.</p><div class="notice">Độ chính xác dictation là chỉ số luyện tập, không quy đổi thành điểm TOEIC. Một số lần chấm có dùng gợi ý hoặc xem đáp án.</div><p class="small muted" style="margin:15px 0 0">${s.complete} bài đã luyện hết · ${streak()} ngày liên tiếp</p></div></div><div class="panel panel-pad" style="margin-top:23px"><h3>Các bài đã luyện</h3>${library.filter(l=>practiced(l)).map(l=>{const answers=Object.values(lp(l).answers).filter(a=>a.checks);const avg=answers.length?Math.round(answers.reduce((s,a)=>s+a.firstScore,0)/answers.length):0;return `<div class="history-row"><div style="flex:1"><b>${e(l.title)}</b><div class="small muted" style="margin-top:6px">${practiced(l)}/${l.segments.length} câu · Lần chấm đầu ${answers.length?avg+'%':'—'}</div></div><div class="bar"><span style="width:${practiced(l)/l.segments.length*100}%"></span></div><button class="btn secondary tiny" data-lesson="${l.id}">Tiếp tục</button></div>`;}).join('')||'<p class="muted small">Chưa có bài đã luyện. Một câu đầu tiên cũng là một khởi đầu.</p>'}</div>`);}
function settingsView(){if(online){onlineSettingsView();return;}shell(`<div class="hero"><div><div class="eyebrow">MAKE THIS SPACE YOURS</div><h1>Học theo<br><span>nhịp của bạn.</span></h1><p>Một không gian cá nhân, chạy ngay trên máy của bạn.</p></div></div><div class="settings-grid"><section class="panel panel-pad"><h3>Thói quen luyện tập</h3><button class="btn secondary" data-action="playback-settings">${icon('settings')}Cài đặt nghe & phím tắt</button><div class="notice">Enter lần đầu kiểm tra, lần tiếp theo sang câu. Sửa đáp án để chấm lại. Bộ dịch Anh–Việt ${status.translation?'đã sẵn sàng offline':'chưa được cài; chạy setup-ai.cmd'}.</div><div class="field"><label for="daily-goal">Mục tiêu nghe mỗi ngày</label><select id="daily-goal">${[5,10,15,20,30,45,60].map(v=>`<option value="${v}" ${+state.settings.goal===v?'selected':''}>${v} phút</option>`).join('')}</select></div><label class="toggle-row"><span>Tự sang câu khi đạt 100%</span><input id="auto-next" type="checkbox" ${state.settings.autoNext?'checked':''}></label><div class="notice">Phần luyện tập luôn bỏ qua viết hoa và dấu câu. “I'm” và “I am” được xem là tương đương; số viết bằng chữ và bằng chữ số vẫn được chấm khác nhau.</div></section><section class="panel panel-pad"><div class="row between"><h3>Whisper trên máy</h3><span class="status-pill ${status.ai?'':'warn'}">${status.ai?'Thư viện AI sẵn sàng':'Chưa cài AI'}</span></div><div class="field"><label for="model">Mô hình nhận dạng tiếng Anh</label><select id="model">${[['tiny.en','Tiny · Nhanh nhất · ~75 MB'],['base.en','Base · Cân bằng · ~145 MB'],['small.en','Small · Ưu tiên độ chính xác · ~486 MB']].map(([v,label])=>`<option value="${v}" ${state.settings.model===v?'selected':''}>${label}</option>`).join('')}</select><small>Chạy CPU với INT8. Mỗi mô hình chỉ tải một lần; sau đó dùng offline. Model lớn có thể xử lý chậm hơn thời lượng bài nghe.</small></div><div class="row between"><span class="small muted" id="model-status">${status.models?.[state.settings.model]?'Mô hình đã có trên máy.':'Chưa tải mô hình này.'}</span><button class="btn secondary" data-action="download-model" ${!status.ai?'disabled':''}>${icon('download')}Tải mô hình</button></div><div id="settings-job"></div>${!status.ai?'<div class="notice">Mở thư mục dự án và chạy <b>setup-ai.cmd</b>, rồi tải lại trang.</div>':''}</section>${storageHTML(storage)}<section class="panel panel-pad"><h3>Dữ liệu và sao lưu</h3><p class="muted small">${storage.mode==='supabase'?'Tiến độ và bài riêng được lưu trên cloud. Xuất JSON để có bản sao tiến độ.':'Tiến độ, từ vựng và cài đặt được lưu tại server local. File nghe và bài cá nhân nằm trong thư mục data.'}</p><div class="row wrap"><button class="btn secondary" data-action="export-state">${icon('download')}Xuất tiến độ JSON</button><label class="btn secondary">${icon('upload')}Nhập tiến độ<input type="file" id="restore-state" accept="application/json,.json" hidden></label></div><div class="notice">JSON chỉ chứa tiến độ, từ vựng và cài đặt. ${storage.mode==='supabase'?'Audio và transcript cần sao lưu riêng từ Supabase.':'Để sao lưu cả media và bài riêng, sao chép thư mục <b>data</b>.'} Nhập JSON sẽ thay thế tiến độ hiện tại.</div></section><section class="panel panel-pad"><h3>Về Dicta</h3><p class="muted small">Web luyện nghe chép chính tả cá nhân. Chế độ local không cần tài khoản hoặc API key. Nhận dạng và dịch chạy trên máy; khi bật cloud, audio và dữ liệu học được lưu trên Supabase. YouTube, tải mô hình và cloud cần Internet.</p><p class="muted small">12 bài mẫu tự biên soạn có giọng tổng hợp Microsoft Zira (Mỹ) và hình nền động đơn giản. Thêm video thật của bạn để đa dạng giọng đọc.</p><a class="about-link" href="https://www.ets.org/toeic/about/listening-reading.html" target="_blank" rel="noopener">Tham khảo cấu trúc Listening từ ETS ↗</a></section></div>`);}
function onlineSettingsView(){shell(`<section class="hero"><div><h1>Cài đặt</h1><p>Điều chỉnh cách luyện và đồng bộ tiến độ.</p></div></section><div class="settings-grid">${online.accountPanel()}<section class="panel panel-pad"><h3>Thói quen luyện tập</h3><button class="btn secondary" data-action="playback-settings">${icon('settings')}Cài đặt nghe & phím tắt</button><div class="field"><label for="daily-goal">Mục tiêu nghe mỗi ngày</label><select id="daily-goal">${[5,10,15,20,30,45,60].map(v=>`<option value="${v}" ${+state.settings.goal===v?'selected':''}>${v} phút</option>`).join('')}</select></div><label class="toggle-row"><span>Tự sang câu khi đạt 100%</span><input id="auto-next" type="checkbox" ${state.settings.autoNext?'checked':''}></label></section><section class="panel panel-pad"><h3>Sao lưu tiến độ</h3><button class="btn secondary" data-action="export-state">${icon('download')}Xuất tiến độ JSON</button>${online.canExportVocabulary() ? '<button class="btn secondary" data-action="export-vocab-backup">Xuất sao lưu từ vựng JSON</button>' : ''}</section><section class="panel panel-pad"><h3>Thêm bài cá nhân</h3><p class="muted small">Tải audio hoặc dán link YouTube, rồi thêm lời thoại.</p><button class="btn secondary" data-action="import">Thêm bài riêng</button></section></div>`);}
function modal(title,body){if(!dialog.open)lastFocus=document.activeElement;dialog.innerHTML=`<div class="modal-head"><h2 id="dicta-modal-heading">${e(title)}</h2><button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon('close')}</button></div><div class="modal-body">${body}</div>`;if(!dialog.open)dialog.showModal();}
function closeModal(){if(activeJob)return toast('Tác vụ AI đang chạy. Hãy chờ hoặc chọn Hủy tác vụ.');cleanupRecording();dialog.close();lastFocus?.focus?.();}
function help(){modal('Một phiên dictation hiệu quả',`<div class="article"><p class="muted">Dành 15 phút tập trung cho 1–2 bài. Ưu tiên nghe rõ chi tiết thay vì chỉ đoán ý chính.</p><ol><li><b>Nghe cả câu ở tốc độ 1×.</b> Chưa mở đáp án. Ghi lại những từ chắc chắn nghe được.</li><li><b>Nghe lặp và hoàn thiện.</b> Dùng tốc độ 0.85× hoặc vòng lặp A–B cho đoạn khó. Quay lại 1× sau đó.</li><li><b>Kiểm tra từng từ.</b> Chú ý từ bị thiếu, đuôi số nhiều, thì và từ chức năng. Điểm là độ khớp văn bản, không đánh giá toàn bộ khả năng nghe hiểu.</li><li><b>Nghe lại sau khi hiểu.</b> Đọc transcript, nghe lại rồi thử nhắc theo (shadowing). Lưu cụm từ còn lạ.</li><li><b>Ôn lại.</b> Dùng “Ôn câu khó” trong bài hoặc ôn từ vựng đến hạn.</li></ol><div class="notice">Thư viện là nội dung tự biên soạn theo các tình huống công việc. Tham khảo cấu trúc bài Listening gồm Part 1–4 từ <a href="https://www.ets.org/toeic/about/listening-reading.html" target="_blank" rel="noopener">ETS</a>. Dicta không phải đề thi chính thức và không liên kết với ETS.</div></div>`);}
function openImport(mode='file'){stop();let savedDraft;try{savedDraft=JSON.parse(localStorage.getItem('dicta-draft')||'null');}catch{}if(savedDraft){draft=savedDraft;renderEditor();toast('Đã mở lại bản nháp chưa lưu.');return;}draft=null;importMode=mode;renderImport();}
function renderImport(){modal('Tạo bài nghe của bạn',`<div class="tabs">${[['file','upload','Tải file'],['youtube','link','YouTube'],['record','mic','Ghi âm']].map(([id,ic,name])=>`<button data-import-tab="${id}" class="${id===importMode?'active':''}">${icon(ic)} &nbsp;${name}</button>`).join('')}</div><div id="import-source">${importMode==='file'?`<div class="dropzone" id="dropzone">${icon('upload')}<h3>Kéo thả bài nghe vào đây</h3><p>Audio / video · MP3, WAV, M4A, MP4, WebM… · Tối đa ${MAX_UPLOAD_LABEL}</p><input id="media-file" type="file" accept="audio/*,video/*,.mkv" aria-label="Chọn file audio hoặc video"></div>`:importMode==='youtube'?`<div class="field"><label for="youtube-url">Link video YouTube</label><input id="youtube-url" type="url" placeholder="https://www.youtube.com/watch?v=…"><small>Video công khai, tối đa 30 phút. YouTube đôi khi chặn tải; bạn có thể chuyển sang tải file lên.</small></div><button class="btn primary" data-action="youtube-import" ${!status.ai?'disabled':''}>${icon('wave')}Lấy audio & tạo transcript local</button>`:`<div class="dropzone"><div id="record-status">${icon('mic')}<h3>Thu âm một bài nghe mới</h3><p>Trình duyệt sẽ xin quyền dùng microphone. Kết thúc ghi âm để tạo bài.</p></div><button class="btn primary" id="record-button" data-action="record">${icon('mic')}Bắt đầu ghi âm</button><p class="small muted" id="record-time" style="margin:12px 0 0">00:00</p></div>`}</div><div id="import-work"></div><div class="notice">${status.ai?'Nhận dạng tiếng Anh bằng Whisper trên máy.':'AI chưa được cài. Chạy setup-ai.cmd để nhận dạng; bạn vẫn có thể tải file rồi nhập transcript.'} Transcript AI cần được kiểm tra trước khi dùng làm đáp án. Dữ liệu không được gửi đến dịch vụ nhận dạng online.</div>`);const zone=$('#dropzone');if(zone){zone.ondragover=event=>{event.preventDefault();zone.style.borderColor='#35665b';};zone.ondrop=event=>{event.preventDefault();const f=event.dataTransfer.files[0];if(f)handleMedia(f);};}}
async function handleMedia(file){if(file.size>MAX_UPLOAD_BYTES)return toast(`File tối đa ${MAX_UPLOAD_LABEL}.`,true);const work=$('#import-work');work.innerHTML='<div class="job-status"><p>Đang lưu file trên máy…</p></div>';try{const upload=await api('/api/upload',{method:'POST',headers:{'X-Filename':encodeURIComponent(file.name),'X-Media-Kind':file.type.startsWith('video/')?'video':'audio'},body:file});draft={title:file.name.replace(/\.[^.]+$/,''),topic:'Cá nhân',part:'3',level:'Advanced',source:importMode==='record'?'Ghi âm của bạn':'File của bạn',...upload,segments:[]};renderImportWork();}catch(err){work.innerHTML=`<p class="error-text">${e(err.message)}</p>`;}}
function renderImportWork(){const work=$('#import-work');work.innerHTML=`<div class="job-status"><p>${icon('check')} File đã sẵn sàng: <b>${e(draft.title)}</b></p><${draft.kind==='video'?'video':'audio'} src="${e(draft.media)}" controls style="width:100%;max-height:180px"></${draft.kind==='video'?'video':'audio'}></div><div class="row wrap"><button class="btn primary" data-action="transcribe" ${!status.ai?'disabled':''}>${icon('wave')}AI tạo transcript</button><label class="btn secondary">${icon('upload')}Nhập SRT / VTT<input type="file" id="subtitle-file" accept=".srt,.vtt" hidden></label><button class="text-btn" data-action="manual-transcript">Nhập thủ công</button></div><div id="import-job"></div>`;}
async function runJob(body,onDone,where='#import-job',resumeId=null){if(activeJob)return toast('Một tác vụ AI đang chạy.');let host=$(where)||$('#import-work');try{const {id}=resumeId?{id:resumeId}:await api('/api/jobs',{method:'POST',body:JSON.stringify(body)});activeJob=id;if(body.action!=='download-model')pendingJob({id,body,draft});for(;;){const job=await api('/api/jobs/'+id);if(job.state==='done'){activeJob=null;pendingJob(null);await onDone(job.result);return;}if(job.state==='error'||job.state==='cancelled')throw new Error(job.message);host=$(where)||$('#import-work')||$('#settings-job');if(host)host.innerHTML=`<div class="job-status" role="status"><p>${e(job.message)}</p><div class="bar"><span style="width:${job.progress||3}%"></span></div><div class="row between" style="margin-top:10px"><span class="small muted">Giữ cửa sổ này mở · ${job.progress||0}%</span><button class="text-btn" data-action="cancel-job">Hủy tác vụ</button></div></div>`;await new Promise(r=>setTimeout(r,1200));}}catch(err){activeJob=null;pendingJob(null);host=$(where)||host;if(host)host.innerHTML=`<div class="notice error-text">${e(err.message)}<br>${body.action==='youtube'?'<div class="row wrap" style="margin-top:12px"><button class="btn secondary tiny" data-action="youtube-import">Thử lại link</button><button class="btn secondary tiny" data-import-tab="file">Tải file từ máy</button></div><span class="small">Đây là lỗi bước lấy âm thanh. Bạn vẫn có thể tạo transcript từ file audio/video hoặc nhập phụ đề SRT/VTT kèm file.</span>':'<span class="small">Bạn có thể thử lại hoặc nhập transcript bằng SRT/VTT.</span>'}</div>`;else toast(err.message,true);}}
function renderEditor(){cleanupRecording();storeDraft(draft);modal(draft.id?'Chỉnh sửa transcript':'Kiểm tra transcript & lưu bài',`<div class="form-row"><div class="field"><label for="lesson-title">Tên bài nghe</label><input id="lesson-title" value="${e(draft.title)}" maxlength="200"></div><div class="field"><label for="lesson-topic">Chủ đề</label><input id="lesson-topic" value="${e(draft.topic||'Cá nhân')}" list="topics" maxlength="80"><datalist id="topics">${[...new Set(library.map(l=>l.topic))].map(t=>`<option value="${e(t)}">`).join('')}</datalist></div><div class="field"><label for="lesson-part">TOEIC Part</label><select id="lesson-part">${[1,2,3,4].map(n=>`<option value="${n}" ${String(n)===draft.part?'selected':''}>Part ${n}</option>`).join('')}</select></div></div><${draft.kind==='video'?'video':'audio'} id="editor-media" src="${e(draft.media)}" controls style="width:100%;max-height:190px"></${draft.kind==='video'?'video':'audio'}><div class="row between" style="margin-top:20px"><p class="small muted" style="margin:0">Mốc thời gian tính bằng giây. Nghe và kiểm tra đáp án trước khi lưu.</p><button class="btn secondary tiny" data-action="add-segment">${icon('plus')}Thêm câu</button></div><div class="editor-wrap"><table class="editor"><thead><tr><th>#</th><th class="time">Bắt đầu</th><th class="time">Kết thúc</th><th>Nội dung tiếng Anh / bản dịch (tùy chọn)</th><th></th></tr></thead><tbody id="segments">${draft.segments.map((s,i)=>segmentRow(s,i)).join('')}</tbody></table></div>${draft.id?'<div class="notice">Lưu transcript sẽ đặt lại tiến độ câu của bài này để dùng đáp án mới.</div>':''}<div id="editor-error" class="error-text" aria-live="polite"></div><div class="modal-footer"><button class="text-btn" data-action="discard-draft">Bỏ bản nháp</button><button class="btn secondary" data-action="close-modal">Để sau</button><button class="btn primary" data-action="save-lesson">${icon('check')}Lưu & luyện ngay</button></div>`);}
function segmentRow(s,i){return `<tr data-segment="${i}"><td>${i+1}</td><td class="time"><input data-start type="number" min="0" step=".01" value="${s.start}" aria-label="Bắt đầu câu ${i+1}"></td><td class="time"><input data-end type="number" min="0" step=".01" value="${s.end}" aria-label="Kết thúc câu ${i+1}"></td><td><textarea data-text aria-label="Transcript câu ${i+1}">${e(s.text)}</textarea><input data-translation value="${e(s.translation||'')}" aria-label="Bản dịch câu ${i+1}" placeholder="Bản dịch / ghi chú (tùy chọn)"></td><td><button class="icon-btn" data-delete-segment="${i}" aria-label="Xóa câu ${i+1}">${icon('close')}</button><button class="icon-btn" data-preview-segment="${i}" aria-label="Nghe câu ${i+1}">${icon('play')}</button></td></tr>`;}
function collectDraft(){if(!$('#lesson-title'))return;draft.title=$('#lesson-title').value;draft.topic=$('#lesson-topic').value;draft.part=$('#lesson-part').value;draft.segments=$$('tr[data-segment]').map(tr=>({start:+$('[data-start]',tr).value,end:+$('[data-end]',tr).value,text:$('[data-text]',tr).value,translation:$('[data-translation]',tr).value}));}
async function saveLesson(){collectDraft();try{const dur=$('#editor-media').duration;let prev=-1;for(const s of draft.segments){if(s.start<0||s.end<=s.start||s.start<prev||!s.text.trim()||(Number.isFinite(dur)&&s.end>dur+.5))throw new Error('Kiểm tra từng câu: nội dung không trống, mốc bắt đầu tăng dần, kết thúc sau bắt đầu và trong thời lượng file.');prev=s.start;}if(!draft.segments.length)throw new Error('Thêm ít nhất một câu transcript.');const saved=await api('/api/lessons'+(draft.id?'/'+draft.id:''),{method:draft.id?'PUT':'POST',body:JSON.stringify(draft)});library=await api('/api/library');if(draft.id&&state.progress[draft.id]){delete state.progress[draft.id];persist();}storeDraft(null);dialog.close();openLesson(saved.id);toast('Đã lưu bài nghe. Bắt đầu thôi!');}catch(err){$('#editor-error').textContent=err.message;}}
function cleanupRecording(){clearInterval(recordTimer);if(record&&record.state==='recording'){record.onstop=null;record.stop();}recordStream?.getTracks().forEach(t=>t.stop());recordStream=null;record=null;}
async function toggleRecording(){if(record?.state==='recording'){record.stop();return;}try{recordStream=await navigator.mediaDevices.getUserMedia({audio:true});const type=['audio/webm;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));record=new MediaRecorder(recordStream,type?{mimeType:type}:undefined);const chunks=[];record.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data);};record.onstop=()=>{clearInterval(recordTimer);recordStream?.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:record.mimeType});const file=new File([blob],'Recording-'+Date.now()+(record.mimeType.includes('mp4')?'.m4a':'.webm'),{type:record.mimeType});record=null;$('#record-button').innerHTML=icon('mic')+'Ghi âm lại';$('#record-status').classList.remove('recording');handleMedia(file);};record.start(1000);let seconds=0;$('#record-button').textContent='Dừng & dùng bản ghi';$('#record-status').classList.add('recording');recordTimer=setInterval(()=>{$('#record-time').textContent=ft(++seconds);if(seconds>=1800)record.stop();},1000);}catch(err){cleanupRecording();toast('Không truy cập được microphone. Kiểm tra quyền của trình duyệt hoặc tải file ghi âm lên.',true);}}

const legacyVocabularyEdits = new WeakMap();

function legacyVocabularyScalars(form) {
  return {
    word: $('#new-word', form).value.trim(), note: $('#new-note', form).value.trim(),
    kind: $('#new-kind', form).value, partOfSpeech: $('#new-part', form).value,
    context: $('#new-context', form).value.trim(),
  };
}

function wordModal(entry) {
  const segment = page === 'practice' ? current?.segments[index] : null;
  const selected = window.getSelection()?.toString().trim();
  const missing = segment && !entry ? compare(segment.text, answer().text).diff.find(item => item.type !== 'correct')?.expected : '';
  if (online?.usesPagedVocabulary()) {
    void openLibraryWordEditor(entry, {
      word: selected || missing || '', context: segment?.text || '', lessonId: segment ? current?.id : undefined,
    }).catch(error => toast(error.message, true));
    return;
  }
  modal(entry ? 'Sửa từ' : 'Thêm từ vào sổ tay',
    vocabularyForm(entry, { word: selected || missing || '', context: segment?.text || '' }));
  if (entry) {
    const form = $('#word-form', dialog);
    const touched = new Set();
    legacyVocabularyEdits.set(form, { baseline: { ...entry, ...legacyVocabularyScalars(form) }, touched, accepted: new Set() });
    form.addEventListener('input', event => {
      const row = event.target.closest('[data-vocab-row]');
      if (row) touched.add(row.dataset.vocabRow);
    });
  }
}

async function openLibraryWordEditor(card, defaults) {
  const owner = online.libraryOwner();
  const { openLibraryCardEditor } = await import('./vocabulary-library-ui.js');
  if (online.libraryOwner() !== owner) return;
  return openLibraryCardEditor(document.body, {
    ...scopedLibraryActions(owner), card, defaults,
    onSaved: () => vocabularyLibraryMount?.refresh(),
  });
}

function saveVocabularyEntry(form) {
  const scalars = legacyVocabularyScalars(form);
  const { word } = scalars;
  if (!word) return;
  const entry = state.words.find(item => item.id === form.dataset.wordId);
  const edit = legacyVocabularyEdits.get(form);
  const editFamily = !entry || edit?.touched.has('family');
  const editPrepositions = !entry || edit?.touched.has('preposition');
  const family = editFamily ? $$('[data-vocab-row="family"]', form).map(row => ({
    part: $('[name="family-part"]', row).value,
    word: $('[name="family-word"]', row).value,
    note: $('[name="family-note"]', row).value,
  })) : [];
  const prepositions = editPrepositions ? $$('[data-vocab-row="preposition"]', form).map(row => ({
    phrase: $('[name="preposition-phrase"]', row).value,
    meaning: $('[name="preposition-meaning"]', row).value,
    sourceIndex: row.dataset.sourceIndex,
  })) : [];
  const previousPrepositions = !entry || edit?.accepted.has('preposition')
    ? wordDetails({ word: form.dataset.detailWord }).prepositions
    : entry.prepositions ?? [];
  let details;
  try {
    details = parseWordDetails(family, prepositions, { headword: word, previousPrepositions });
  } catch (error) {
    $('#vocab-form-error').textContent = error.message;
    return;
  }
  const inputs = { ...scalars, ...(editFamily && { family: details.family }),
    ...(editPrepositions && { prepositions: details.prepositions }) };
  const patch = entry ? changedCardContent(edit?.baseline ?? entry, inputs) : inputs;
  if (entry && !Object.keys(patch).length) { closeModal(); return; }
  const draft = entry ? { ...entry, ...patch } : patch;
  if (state.words.some(item => item !== entry && !item.deletedAt && vocabularyIdentity(item) === vocabularyIdentity(draft))) {
    $('#vocab-form-error').textContent = 'Sổ tay đã có thẻ cùng từ, từ loại và nghĩa.';
    return;
  }
  const similar = state.words.some(item => item !== entry && !item.deletedAt && wordKey(item.word) === wordKey(word));
  const words = entry ? state.words.map(item => item === entry ? draft : item)
    : [...state.words, { ...draft, id: crypto.randomUUID(), lessonId: page === 'practice' ? current?.id : null, stage: 0, due: dayKey() }];
  if (!saveVocabularyWords(words)) return;
  dialog.close();
  if (page === 'words') {
    vocabularyFilters.tab = 'notebook';
    wordsView();
    $('#vocab-query').focus();
  }
  if (similar) toast('Sổ tay có thẻ cùng cách viết với nghĩa hoặc từ loại khác.');
}

function addVocabularyFromDeck(deckId, entryIndex) {
  const deck = toeicDecks.find(item => item.id === deckId);
  if (!deck) return;
  const available = newDeckWords(deck, state.words, { bySense: true });
  const selected = entryIndex === undefined ? available : available.filter(entry => entry === deck.entries[+entryIndex]);
  if (!selected.length) return;
  const previous = new Set(visibleVocabulary(state.words).map(entry => wordKey(entry.word)));
  const similar = selected.some(entry => previous.has(wordKey(entry.word)));
  const due = dayKey();
  if (!saveVocabularyWords([...state.words, ...selected.map(entry => ({ ...entry, id: crypto.randomUUID(), due, stage: 0 }))])) return;
  vocabularyFilters.openDeck = deckId;
  wordsView();
  $(`#vocab-deck-${deckId} summary`)?.focus();
  if (similar) toast('Sổ tay có thẻ cùng cách viết với nghĩa hoặc từ loại khác.');
}

const legacyReviewDeck = word => wordKey(word.topic) ? 'topic:' + wordKey(word.topic) : 'uncategorized';

async function openVocabularyReview({ deckId = null } = {}) {
  const owner = online?.libraryOwner();
  const paged = Boolean(online?.usesPagedVocabulary());
  const { showVocabularyReview } = await import('./vocabulary-review-ui.js');
  if (page !== 'words' || reviewDialog?.open || online?.libraryOwner() !== owner) return;

  function ensureOwner() {
    if (online?.libraryOwner() !== owner) throw new Error('Phiên đăng nhập vừa thay đổi.');
  }
  const refresh = () => {
    if (page !== 'words' || online?.libraryOwner() !== owner) return;
    if (vocabularyLibraryMount) void vocabularyLibraryMount.refresh();
    else wordsView();
  };
  let refreshAfterClose = false;
  reviewDialog = showVocabularyReview({
    owner, initialDeckId: deckId,
    checkAi: owner && online?.checkVocabularySentence
      ? (input, signal) => online.checkVocabularySentence(input, { owner, signal })
      : undefined,
    async readDecks() {
      ensureOwner();
      if (paged) return (await online.vocabularyLibrary.readContext()).decks;
      return [...new Map(visibleVocabulary(state.words).map(word => {
        const id = legacyReviewDeck(word);
        return [id, { id, name: String(word.topic ?? '').trim() || 'Chưa phân loại' }];
      })).values()];
    },
    sessionStore: owner && online?.reviewStore,
    async createSource(settings, signal, storedSnapshot) {
      ensureOwner();
      const today = dayKey();
      if (!paged) {
        const words = visibleVocabulary(state.words).map(word => ({ ...word, deckIds: [legacyReviewDeck(word)] }));
        const snapshot = storedSnapshot ?? localReviewSnapshot(words, { ...settings, today });
        return createSnapshotReviewSource(snapshot, async ids => {
          ensureOwner();
          const selected = new Set(ids);
          return state.words.filter(word => selected.has(word.id));
        });
      }
      let local;
      let snapshot = storedSnapshot;
      if (!snapshot) {
        try {
          snapshot = await online.openLibraryReviewSnapshot(settings, { seed: crypto.randomUUID(), today, signal });
        } catch (error) {
          ensureOwner();
          if (signal.aborted || error.code) throw error;
          local = await online.vocabularyLibrary.offlineCards();
          ensureOwner();
          if (!local.length) throw error;
          snapshot = { ...localReviewSnapshot(local, { ...settings, today }), offline: true };
        }
      } else if (snapshot.offline && navigator.onLine === false) {
        local = await online.vocabularyLibrary.offlineCards();
      }
      ensureOwner();
      const cached = local?.length ? new Map(local.map(word => [word.id, word])) : null;
      return createSnapshotReviewSource(snapshot, async ids => {
        ensureOwner();
        if (cached) return ids.map(id => cached.get(id)).filter(Boolean);
        return online.readReviewCards(ids, signal);
      }, { offline: Boolean(cached) });
    },
    async saveSchedule(operation) {
      ensureOwner();
      if (paged) {
        const [receipt] = await online.commitVocabulary([operation]);
        if (receipt?.status === 'conflict') return 'conflict';
        if (!savedLibraryOperation(receipt)) throw new Error('Chưa lưu được lịch ôn. Hãy mở lại lượt ôn để tải lịch mới nhất.');
      } else {
        const word = state.words.find(entry => entry.id === operation.cardId && !entry.deletedAt);
        if (!word || !saveVocabularyWords(state.words.map(entry => entry === word ? { ...word, ...operation.value } : entry))) {
          throw new Error('Chưa lưu được lịch ôn. Bạn có thể chọn Ôn ngay để luyện.');
        }
      }
      if (!reviewDialog?.open) refresh();
      else refreshAfterClose = true;
      return true;
    },
    async saveExample(sentence, card) {
      ensureOwner();
      const context = sentence.trim();
      if (!context || [...context].length > 500) throw new Error('Ví dụ cần từ 1 đến 500 ký tự.');
      let status = 'saved';
      if (paged) {
        const [receipt] = await online.commitVocabulary([{
          id: crypto.randomUUID(), kind: 'content-patch', cardId: card.id, version: card.contentVersion,
          value: { context },
        }]);
        if (receipt?.status === 'conflict') throw new Error('Thẻ đã đổi trên thiết bị khác. Hãy mở lại thẻ trước khi lưu ví dụ.');
        if (!savedLibraryOperation(receipt)) throw new Error('Chưa lưu được ví dụ cho thẻ này.');
        status = receipt.status;
      } else {
        const word = state.words.find(entry => entry.id === card.id && !entry.deletedAt);
        if (!word || (word.context ?? '') !== (card.context ?? '')) {
          throw new Error('Thẻ đã thay đổi. Hãy mở lại thẻ trước khi lưu ví dụ.');
        }
        if (!saveVocabularyWords(state.words.map(entry => entry === word ? { ...word, context } : entry))) {
          throw new Error('Chưa lưu được ví dụ cho thẻ này.');
        }
      }
      if (!reviewDialog?.open) refresh();
      else refreshAfterClose = true;
      return status;
    },
    onClose() {
      reviewDialog = undefined;
      if (refreshAfterClose) refresh();
    },
  });
}

function download(name,content,type='application/json'){const url=URL.createObjectURL(new Blob([content],{type}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
function exportSrt(){const stamp=n=>{const ms=Math.round(n*1000);return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');};download(current.title.replace(/[^\w -]/g,'')+'.srt',current.segments.map((s,i)=>`${i+1}\n${stamp(s.start)} --> ${stamp(s.end)}\n${s.text}\n`).join('\n'),'text/plain;charset=utf-8');}
document.addEventListener('click',async event=>{const btn=event.target.closest('button,a,label');if(!btn)return;try{
  if(btn.dataset.action==='online-account'&&online){online.showAccount();return;}
  if (online && btn.dataset.action === 'import') {
    online.showLessonForm(dialog, async id => {
      library = await api('/api/library');
      await openLesson(id);
    });
    return;
  }
  if (online && btn.dataset.action === 'edit-timing' && current?.custom) {
    stop();
    const id = current.id;
    online.showTimingEditor(dialog, current, async () => {
      library = await api('/api/library');
      await openLesson(id);
    });
    return;
  }
  if (online && btn.dataset.action === 'import-guest') { btn.disabled = true; await online.importGuestProgress(); return; }
  if (online && btn.dataset.action === 'decline-guest') { online.declineGuestImport(); return; }
  if (online && btn.dataset.action === 'retry-online') { btn.disabled = true; await online.retry(); return; }
  if (online && btn.dataset.action === 'export-vocab-drafts') {
    download('dicta-vocab-drafts-' + dayKey() + '.json', JSON.stringify(online.rejectedVocabulary(), null, 2));
    return;
  }
  if (online && btn.dataset.action === 'export-vocab-backup') {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const { backup, hasLocalChanges } = await online.exportVocabulary();
      download('dicta-vocab-' + dayKey() + '.json', JSON.stringify(backup, null, 2));
      if (hasLocalChanges) toast('Bản sao chứa dữ liệu trên máy chủ. Thiết bị này còn thay đổi chưa đồng bộ.');
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }
    return;
  }
  if(btn.dataset.action==='refresh-storage'){storage=await api('/api/storage');settingsView();return;}
  if(btn.dataset.nav){go(btn.dataset.nav);return;}if(btn.dataset.lesson){openLesson(btn.dataset.lesson);return;}if(btn.dataset.filter){filter=btn.dataset.filter;libraryView(page==='home');return;}if(btn.dataset.sentence!==undefined){switchSentence(+btn.dataset.sentence);return;}
  if(btn.dataset.importTab){if(activeJob)return toast('Hãy chờ hoặc hủy tác vụ đang chạy.');cleanupRecording();importMode=btn.dataset.importTab;draft=null;renderImport();return;}
  if(btn.dataset.deleteSegment!==undefined){collectDraft();draft.segments.splice(+btn.dataset.deleteSegment,1);renderEditor();return;}
  if(btn.dataset.previewSegment!==undefined){collectDraft();const s=draft.segments[+btn.dataset.previewSegment],media=$('#editor-media');if(s.end<=s.start)return toast('Kiểm tra mốc thời gian.',true);media.currentTime=s.start;await media.play();media.ontimeupdate=()=>{if(media.currentTime>=s.end){media.pause();media.ontimeupdate=null;}};return;}
  if (btn.dataset.savePhrase) {
    const draft = { id: crypto.randomUUID(), word: btn.dataset.savePhrase, note: btn.dataset.meaning, kind: btn.dataset.kind,
      context: [...current.segments[index].text].slice(0,500).join(''), lessonId: current.id, due: dayKey(), stage: 0 };
    if (online?.usesPagedVocabulary()) {
      await openLibraryWordEditor(null, draft);
      return;
    }
    if (state.words.some(item => !item.deletedAt && vocabularyIdentity(item) === vocabularyIdentity(draft))) {
      return toast('Sổ tay đã có cụm từ với nghĩa này.');
    }
    const similar = state.words.some(item => !item.deletedAt && wordKey(item.word) === wordKey(draft.word));
    if (saveVocabularyWords([...state.words,draft])) {
      btn.textContent = 'Trong sổ tay';
      btn.disabled = true;
      if (similar) toast('Sổ tay có thẻ cùng cách viết với nghĩa hoặc từ loại khác.');
    }
    return;
  }

  if (btn.dataset.vocabTab) {
    vocabularyFilters.tab = btn.dataset.vocabTab;
    wordsView();
    $(`.vocab-tabs [data-vocab-tab="${btn.dataset.vocabTab}"]`)?.focus();
    return;
  }
  if (btn.dataset.vocabDeck) { addVocabularyFromDeck(btn.dataset.vocabDeck, btn.dataset.vocabEntry); return; }
  if (btn.dataset.addVocabRow) {
    const group = btn.dataset.addVocabRow;
    legacyVocabularyEdits.get(btn.closest('form'))?.touched.add(group);
    const list = group === 'family' ? $('#vocab-family-rows') : $('#vocab-preposition-rows');
    list.insertAdjacentHTML('beforeend', vocabularyDetailRow(group));
    $('select, input', list.lastElementChild)?.focus();
    return;
  }
  if (btn.hasAttribute('data-remove-vocab-row')) {
    const row = btn.closest('[data-vocab-row]');
    legacyVocabularyEdits.get(btn.closest('form'))?.touched.add(row.dataset.vocabRow);
    const add = $('[data-add-vocab-row]', row.closest('.vocab-detail-section'));
    row.remove();
    add?.focus();
    return;
  }
  if (btn.dataset.vocabUseSuggestions) {
    const group = btn.dataset.vocabUseSuggestions;
    const block = btn.closest('[data-vocab-suggestion-group]');
    const list = group === 'family' ? $('#vocab-family-rows') : $('#vocab-preposition-rows');
    const edit = legacyVocabularyEdits.get(btn.closest('form'));
    edit?.touched.add(group);
    edit?.accepted.add(group);
    list.replaceChildren($('template', block).content.cloneNode(true));
    block.remove();
    $('input:not([type="hidden"]), select', list)?.focus();
    return;
  }
  if (btn.dataset.editWord) {
    const entry = state.words.find(item => item.id === btn.dataset.editWord);
    if (entry) wordModal(entry);
    return;
  }
  if (btn.dataset.deleteWord) {
    deleteVocabularyWord(btn.dataset.deleteWord);
    return;
  }
  if (btn.dataset.action === 'vocabulary-review') {
    await openVocabularyReview({ deckId: btn.dataset.reviewTopic ? legacyReviewDeck({ topic: btn.dataset.reviewTopic }) : null });
    return;
  }
  const action=btn.dataset.action;if(!action)return;
  if (action === 'more-vocabulary') {
    const oldCount = vocabularyFilters.limit;
    vocabularyFilters.limit += 80;
    refreshNotebook();
    $$('#vocab-notebook .vocab-card')[oldCount]?.querySelector('button')?.focus();
    return;
  }
  if(action==='menu'){
    const open = $('.shell').classList.toggle('menu-open');
    $('.mobile-menu').setAttribute('aria-expanded', open);
    if (open) $('.sidebar .brand').focus();
    else $('.mobile-menu').focus();
  }
  else if(action==='help')help();else if(action==='import')openImport();else if(action==='close-modal')closeModal();
  else if(action==='play') {if(playing||player?.active){stop();}else await playSegment(true);}
  else if(action==='replay')await playSegment();else if(action==='prev')switchSentence(index-1);else if(action==='next')nextSentence();
  else if(action==='check')checkAnswer();else if(action==='hint')showHint();else if(action==='reveal'){const a=answer();a.revealed=true;touchDraft(a);persist();showFeedback();updateSentenceBadges();}
  else if(action==='review-hard')reviewHard();else if(action==='restart'){modal('Luyện lại bài này?',`<p>Bản ghi câu trả lời và điểm của bài này sẽ được đặt lại. Thời gian học và từ vựng đã lưu vẫn được giữ.</p><div class="modal-footer"><button class="btn secondary" data-action="close-modal">Giữ tiến độ</button><button class="btn primary" data-action="confirm-restart">Luyện từ đầu</button></div>`);}
  else if(action==='confirm-restart'){delete state.progress[current.id];reviewMode=false;persist(true);dialog.close();switchSentence(0);}
  else if(action==='full-listen'){stop();const m=playbackMedia();$('#seek').min=0;$('#seek').max=Number.isFinite(m.duration)?m.duration:current.segments.at(-1).end;$('#end-time').textContent=ft(+$('#seek').max);m.currentTime=0;await m.play();toast('Đang nghe toàn bài. Bấm nghe lại để quay về câu hiện tại.');}
  else if(action==='ab-toggle')$('#ab-controls').hidden=!$('#ab-controls').hidden;
  else if(action==='ab-apply'){const start=+$('#ab-a').value,end=+$('#ab-b').value,dur=playbackMedia().duration;if(start<0||end<=start||Number.isFinite(dur)&&end>dur)return toast('Mốc A–B không hợp lệ.',true);ab={start,end};const a=answer();a.range={start,end};touchDraft(a);persist();await playSegment();toast('Đã chọn đoạn A–B. Đặt Lặp = ∞ nếu muốn nghe liên tục.');}
  else if(action==='ab-reset'){ab=null;const a=answer();delete a.range;touchDraft(a);persist();stop();refreshBounds();}
  else if(action==='mark-a'){$('#ab-a').value=playbackMedia().currentTime.toFixed(2);}
  else if(action==='mark-b'){$('#ab-b').value=playbackMedia().currentTime.toFixed(2);}
  else if(action==='playback-settings')playbackSettings();else if(action==='save-playback')savePlayback();
  else if(action==='reset-hotkeys'){$$('[data-hotkey]').forEach(el=>{el.dataset.combo=defaultShortcuts[el.dataset.hotkey];el.value=displayCombo(el.dataset.combo);});}
  else if(action==='retry-language')loadLanguage();
  else if(action==='export-srt')exportSrt();else if(action==='save-word'||action==='new-word')wordModal();

  else if(action==='export-state')download('dicta-progress-'+dayKey()+'.json',JSON.stringify({app:'dicta',version:1,exportedAt:new Date().toISOString(),state},null,2));
  else if(action==='transcribe'){await runJob({action:'transcribe',media:draft.media,model:state.settings.model},result=>{draft.segments=result.segments;renderEditor();});}
  else if(action==='youtube-import'){const url=$('#youtube-url').value.trim();if(!/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url))return toast('Nhập link YouTube hợp lệ.',true);$('#import-work').innerHTML='<div id="import-job"></div>';await runJob({action:'youtube',url,model:state.settings.model},result=>{draft={...result,topic:'Cá nhân',part:'3',level:'Advanced',source:'YouTube · Transcript Whisper local'};renderEditor();});}
  else if(action==='manual-transcript'){draft.segments=[{start:0,end:5,text:'',translation:''}];renderEditor();}
  else if(action==='add-segment'){collectDraft();const start=draft.segments.at(-1)?.end||0;draft.segments.push({start,end:start+5,text:'',translation:''});renderEditor();}
  else if(action==='discard-draft'){storeDraft(null);draft=null;renderImport();}
  else if(action==='save-lesson')await saveLesson();else if(action==='record')await toggleRecording();
  else if(action==='cancel-job'){if(activeJob)await api('/api/jobs/'+activeJob,{method:'DELETE'});}
  else if(action==='edit-lesson'){stop();draft=structuredClone(current);if(!draft.custom){delete draft.id;draft.title+=' (bản của tôi)';}renderEditor();}
  else if(action==='delete-lesson'){confirmDeleteLesson(current);}
  else if(action==='confirm-delete'){await api('/api/lessons/'+current.id,{method:'DELETE'});delete state.progress[current.id];persist(true);library=await api('/api/library');current=null;dialog.close();go('library');}
  else if(action==='download-model'){await runJob({action:'download-model',model:state.settings.model},async()=>{status=await api('/api/status');toast('Mô hình đã sẵn sàng.');if(page==='settings')settingsView();},'#settings-job');}
}catch(err){toast(err.message,true);}});
document.addEventListener('input',event=>{const el=event.target;if(el.closest('.editor')||['lesson-title','lesson-topic'].includes(el.id)){collectDraft();storeDraft(draft);}if(el.id==='answer'){const a=answer();a.text=el.value;a.checkedText=null;touchDraft(a);updatePrimaryAction();$('#word-count').textContent=tokens(el.value).length+' từ đã viết';persist();}else if(el.id==='search'){query=el.value;$('#lesson-cards').innerHTML=cardsHTML(page==='home');}else if(el.id==='seek'){playbackMedia().currentTime=+el.value;}else if(el.id==='vocab-query'){vocabularyFilters.query=el.value;refreshNotebook();}});
document.addEventListener('change',async event=>{const el=event.target;try{
  if(el.id==='part-filter'){partFilter=el.value;$('#lesson-cards').innerHTML=cardsHTML(page==='home');}else if(el.id==='level-filter'){levelFilter=el.value;$('#lesson-cards').innerHTML=cardsHTML(page==='home');}else if(el.id==='topic-filter'){filter=el.value||'all';libraryView(page==='home');}
  else if(['speed','repeat','gap'].includes(el.id)){const wasActive=player?.active;state.settings[el.id]=+el.value;if(wasActive){stop();if(el.id==='speed')playSegment(true);}else if(el.id==='speed')playbackMedia().playbackRate=+el.value;persist();}
  else if(el.id==='daily-goal'){state.settings.goal=+el.value;persist();settingsView();}else if(el.id==='auto-next'){state.settings.autoNext=el.checked;persist();}
  else if(el.id==='model'){state.settings.model=el.value;persist();$('#model-status').textContent=status.models?.[el.value]?'Mô hình đã có trên máy.':'Chưa tải mô hình này.';}
  else if(el.id==='vocab-type'){vocabularyFilters.type=el.value;refreshNotebook();}
  else if(el.id==='lesson-part'){collectDraft();storeDraft(draft);}
  else if(el.id==='media-file'&&el.files[0])await handleMedia(el.files[0]);
  else if(el.id==='subtitle-file'&&el.files[0]){draft.segments=parseSubtitles(await el.files[0].text());renderEditor();}
  else if(el.id==='restore-state'&&el.files[0]){const value=JSON.parse(await el.files[0].text());if(value.app!=='dicta'||!value.state?.settings||!value.state?.progress||!Array.isArray(value.state?.words)||!value.state?.days)throw new Error('File sao lưu Dicta không hợp lệ.');window.pendingRestore=value.state;modal('Thay thế tiến độ hiện tại?',`<p>Nhập bản sao lưu sẽ thay thế tiến độ, từ vựng và cài đặt hiện có. Media và thư viện bài nghe được giữ.</p><div class="modal-footer"><button class="btn secondary" data-action="close-modal">Hủy</button><button class="btn primary" id="confirm-restore">Nhập bản sao lưu</button></div>`);$('#confirm-restore').onclick=()=>{state={...defaults,...window.pendingRestore,settings:{...defaults.settings,...window.pendingRestore.settings,shortcuts:{...defaultShortcuts,...window.pendingRestore.settings?.shortcuts}}};delete window.pendingRestore;persist();dialog.close();settingsView();toast('Đã nhập tiến độ.');};}
}catch(err){toast(err.message,true);}});

document.addEventListener('submit', event => {
  if (event.target.id === 'word-form') {
    event.preventDefault();
    saveVocabularyEntry(event.target);
  }
});
dialog.addEventListener('cancel',event=>{event.preventDefault();closeModal();});dialog.addEventListener('close', () => {
  $$('audio,video', dialog).forEach(media => media.pause());
  cleanupRecording();
});
document.addEventListener('keydown',event=>{
  if (event.key === 'Escape' && !dialog.open && $('.shell')?.classList.contains('menu-open')) {
    event.preventDefault();
    $('.mobile-menu').click();
    return;
  }
  if(event.target.matches?.('[data-hotkey]')){event.preventDefault();if(event.isComposing||event.repeat)return;const combo=keyCombo(event);if(!combo)return;if(!validShortcut(combo)){$('#playback-error').textContent='Dùng tổ hợp có Ctrl/Alt/Meta; tránh phím tải lại / đóng trang.';return;}event.target.dataset.combo=combo;event.target.value=displayCombo(combo);$('#playback-error').textContent='';return;}
  if(page!=='practice'||online?.isWholeLesson(current)||dialog.open||event.isComposing||event.keyCode===229||event.repeat)return;
  if(event.target.id==='answer'&&event.key==='Enter'&&!event.altKey&&!event.metaKey){event.preventDefault();submitAnswer();return;}
  if(event.target.id!=='answer'&&event.target.matches?.('input,textarea,select,[contenteditable]'))return;
  const combo=keyCombo(event),keys=state.settings.shortcuts;const action=Object.keys(keys).find(k=>keys[k]===combo);if(!action)return;event.preventDefault();
  if(action==='toggle'){if(playing||player?.active)stop();else playSegment(true);}else if(action==='replay')playSegment();else if(action==='next')nextSentence();else if(action==='previous')switchSentence(index-1);
});
setInterval(()=>{if(page==='practice'&&playbackMedia()&&!playbackMedia().paused){today().seconds++;const n=Math.floor(today().seconds/60);if($('#goal-minutes'))$('#goal-minutes').textContent=n+' / '+state.settings.goal+' phút';if($('#goal-bar'))$('#goal-bar').style.width=Math.min(100,n/state.settings.goal*100)+'%';if(today().seconds%(online?30:5)===0)persist();}},1000);
window.addEventListener('pagehide',()=>{if(!hydrated||(!stateDirty&&!online))return;clearTimeout(saveTimer);if(online){recordOnline();return;}fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(state),keepalive:true}).catch(()=>{});});
try{const [lessonState,info,storageInfo]=await Promise.all([online?online.loadOnlineSession():Promise.all([api('/api/library'),api('/api/state')]).then(([library,state])=>({library,state})),api('/api/status'),api('/api/storage').catch(()=>({mode:'unknown'}))]); const {library:lessons,state:saved}=lessonState;library=lessons;status=info;storage=storageInfo;state={...defaults,...saved,settings:{...defaults.settings,...saved.settings,shortcuts:{...defaultShortcuts,...saved.settings?.shortcuts}}};online?.setBaseline(state);hydrated=true;go('home');let pending;try{if(!online)pending=JSON.parse(localStorage.getItem('dicta-pending')||'null');}catch{}if(pending){draft=pending.draft;importMode=pending.body.action==='youtube'?'youtube':'file';renderImport();$('#import-work').innerHTML='<div id="import-job"></div>';runJob(pending.body,result=>{draft=pending.body.action==='youtube'?{...result,topic:'Cá nhân',part:'4',level:'Advanced',source:'YouTube · Transcript Whisper local'}:{...draft,segments:result.segments};renderEditor();},'#import-job',pending.id);toast('Đang khôi phục tác vụ AI.');}}catch(err){$('#app').innerHTML=`<div class="boot">dicta<span>.</span><p>${e(err.message)}<br>${online?'Kiểm tra cấu hình Supabase rồi tải lại trang.':'Kiểm tra server local rồi tải lại trang.'}</p>${online?`<button class="btn secondary" data-action="online-account">Tài khoản</button>`:''}</div>`;}
