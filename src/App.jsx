import React, { useState, useEffect, useRef } from 'react';

const times = [
  '09:00 AM',
  '11:00 AM',
  '01:00 PM',
  '03:00 PM',
  '05:00 PM',
  '07:00 PM',
  '09:00 PM',
  '11:00 PM'
];

const today = () =>
  new Date(Date.now() + 23400000)
    .toISOString().slice(0, 10);

async function api(path, body) {
  const res = await fetch('/api/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body !== undefined ? {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    } : {})
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }

  return data;
}

export default function App() {

  const isAdminPage =
    window.location.pathname.replace(/\/+$/, '') === '/admin';

  const [tab, setTab] = useState(
    isAdminPage ? 'admin' : 'home'
  );

  const [date, setDate] = useState(today);
  const [currentDate, setCurrentDate] = useState(today);
  const [results, setResults] = useState([]);
  const [latest, setLatest] = useState(null);
  const [mode,setMode]=useState('live');
  const [autoOpen,setAutoOpen]=useState(true);
  const [control,setControl]=useState(null);
  const [controlError,setControlError]=useState('');
  const closed=mode==='closed';
  const paused=mode==='paused';
  const [clock, setClock] = useState(null);
  const [serverOffset, setServerOffset] = useState(null);
  useEffect(() => {
    if (serverOffset === null) return;
    const tick = () => setClock(Date.now() + serverOffset);
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [serverOffset]);
  const held = latest?.source === 'simulation' && clock !== null && clock < Date.parse(latest.ends_at);
  const [shownCrypto, setShownCrypto] = useState(null);
  const [blinking, setBlinking] = useState(false);
  const pendingCrypto = useRef(null);
  useEffect(() => {
    pendingCrypto.current = latest?.source === 'crypto' ? latest : null;
  }, [latest]);
  const liveActive = mode==='live' && latest?.source === 'crypto' && tab === 'home' && !isAdminPage;
  useEffect(() => {
    if (!liveActive) {
      setBlinking(false);
      setShownCrypto(null);
      return;
    }
    setShownCrypto(pendingCrypto.current);
    let timers = [];
    const cycle = () => {
      setBlinking(true);
      timers = [setTimeout(() => {
        setShownCrypto(pendingCrypto.current);
        setBlinking(false);
        timers.push(setTimeout(cycle, 50));
      }, 10000)];
    };
    cycle();
    return () => timers.forEach(clearTimeout);
  }, [liveActive]);
  const visible = paused ? latest : closed ? null : latest?.source === 'simulation' ? (held ? latest : null) : latest?.source === 'crypto' ? (shownCrypto || latest) : null;
  const animateLive = mode==='live' && blinking && latest?.source === 'crypto';
  const stampTime = visible?.source === 'simulation' ? Date.parse(visible.publish_at) : Date.parse(visible?.captured_at ?? '');
  const stamp = !Number.isFinite(stampTime) ? '' : new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Yangon',year:'numeric',month:'2-digit',day:'2-digit'}).format(stampTime).split('/').reverse().join('-') + ' | ' + new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Yangon',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(stampTime);
  const [admin, setAdmin] = useState(false);
  const [viewers, setViewers] = useState(null);
  useEffect(() => {
    if (isAdminPage && !admin) return;
    let active = true, pending = false;
    let id;
    if (!isAdminPage) {
      try {
        id = localStorage.getItem('jordan-viewer-id');
        if (!id) { id = crypto.randomUUID(); localStorage.setItem('jordan-viewer-id', id); }
      } catch { id = crypto.randomUUID(); }
    }
    const refresh = async () => {
      if (pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const data = await api('viewers', isAdminPage || admin ? undefined : {id});
        if (active) setViewers(data.count);
      } catch { if (active) setViewers(null); }
      finally { pending = false; }
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [isAdminPage, admin]);
  const [password, setPassword] = useState('');
  const [round, setRound] = useState(1);
  const [setValue, setSetValue] = useState('');
  const [marketValue, setMarketValue] = useState('');
  const [auto, setAuto] = useState(true);
  const [history, setHistory] = useState([]);
  const [publicDays, setPublicDays] = useState([]);
  const dayCount = 30;
  const [historyDate, setHistoryDate] = useState(today);
  const [drafts, setDrafts] = useState({});
  useEffect(() => {
    if (tab !== 'calendar' || isAdminPage) return;
    let active = true;
    const days = Array.from({length:dayCount}, (_,i) => new Date(Date.parse(date+'T00:00:00Z')-i*86400000).toISOString().slice(0,10));
    setPublicDays([]);
    (async () => {
      for (let i = 0; i < days.length && active; i += 5) {
        const rows = await Promise.all(days.slice(i, i + 5).map(async d => ({date:d, ...(await api('results?date='+d))})));
        if (active) setPublicDays(previous => [...previous, ...rows]);
      }
    })().catch(e=>{if(active)setMessage(e.message)});
    return ()=>{active=false};
  }, [tab,date,dayCount,isAdminPage]);
  async function saveRounds() {
    setBusy(true); setMessage('');
    try {
      if (historyDate >= today()) throw Error('Choose a past date for history editing');
      const entries=Object.entries(drafts).filter(([_,r])=>r !== '');
      if (!entries.length) throw Error('Enter a 2D result first');
      if(entries.some(([_,r])=>!/^\d{2}$/.test(r))) throw Error('Enter two digits (00–99)');
      for(const [n,r] of entries) await api('admin/result',{result_date:historyDate,round_number:Number(n),result_number:r,action:'history'});
      await loadHistory(historyDate); setMessage('Rounds saved');
    } catch(e){setMessage(e.message+' — reload date to check saved rounds');} finally{setBusy(false)}
  }
  const computed = /^\d+\.\d{2}$/.test(setValue) && /^\d+\.\d{2}$/.test(marketValue) ? setValue.slice(-1)+marketValue.split('.')[0].slice(-1) : '--';
  async function loadHistory(d) {
    const data=await api('admin/schedules?date='+d);
    setHistory(data.results || []);
    setDrafts({});
  }
  const [adminDate, setAdminDate] = useState(today);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(isAdminPage);

  const selectedDate =
    tab === 'calendar' ? date : currentDate;

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDate(today());
    }, 10000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {

    if (isAdminPage) return;

    let active = true;
    let loading = false;

    async function load() {
      if (loading) return;
      loading = true;
      const [daily, last, time] = await Promise.allSettled([
        api('results?date=' + selectedDate), api('latest'), api('time')
      ]);
      loading = false;
      if (!active) return;
      if (daily.status === 'fulfilled') setResults(daily.value.results || []);
      if (last.status === 'fulfilled') {
        setLatest(last.value.result || null);
        setMode(last.value.mode || "live");
        setAutoOpen(last.value.auto_open !== false);
        setOnline(Boolean(last.value.result));
      } else { setOnline(false); setLatest(null); }
      const serverTime = time.status === 'fulfilled' ? time.value.server_time : last.status === 'fulfilled' ? last.value.server_time : null;
      if (Number.isFinite(serverTime)) setServerOffset(serverTime - Date.now());

    }

    setResults([]);
    load();

    const timer = setInterval(load, 5000);

    return () => {
      active = false;
      clearInterval(timer);
    };

  }, [selectedDate, tab, isAdminPage]);

  useEffect(() => {

    let active = true;
    const check = () => api('admin/session')
      .then(data => {
        if (active) setAdmin(data.authenticated);
      })
      .catch(() => {
        if (active) setAdmin(false);
      })
      .finally(() => { if (active) setChecking(false); });
    check();
    const timer = setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", check); };
  }, [isAdminPage]);

  useEffect(() => {
    if (!isAdminPage || !admin) return;
    setHistory([]);
    loadHistory(historyDate).catch(e=>setMessage(e.message));
  }, [admin, historyDate]);

  useEffect(()=>{
    if(!admin) return;
    let active=true;
    const refresh=()=>api('admin/live-control').then(c=>{if(active)setControl(c)}).catch(e=>{if(active)setControlError(e.message)});
    refresh(); const timer=setInterval(refresh,5000);
    return ()=>{active=false;clearInterval(timer)};
  },[isAdminPage,admin]);
  async function changeControl(body){
    setBusy(true);setControlError('');
    try{const next=await api('admin/live-control',body);setControl(next);if(!isAdminPage){const last=await api('latest');setLatest(last.result||null);setMode(last.mode||'live');setAutoOpen(last.auto_open!==false);setOnline(Boolean(last.result));}}
    catch(e){setControlError('သိမ်းဆည်း၍ မရပါ။ '+e.message);try{setAdmin((await api('admin/session')).authenticated);}catch{setAdmin(false);}}
    finally{setBusy(false);}
  }
  function navigate(next) {
    if (isAdminPage) return;
    setMessage('');
    setTab(next);
    window.scrollTo(0, 0);
  }

  async function login(e) {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    try {
      await api('admin/login', { password });

      setAdmin(true);
      setOnline(true);
      setPassword('');

    } catch (error) {
      setMessage(error.message);

    } finally {
      setBusy(false);
    }
  }

  async function save(e, action = "schedule") {
    e.preventDefault();

    setBusy(true);
    setMessage('');

    setNotice(null);
    try {
      await api('admin/result', {
        result_date: adminDate,
        round_number: Number(round),
        set_value: setValue, market_value: marketValue, auto, action
      });

      const text = action === 'undo' ? 'ထုတ်ပြန်ထားသော ရလဒ်ကို ပြန်လည်ရုပ်သိမ်းပြီးပါပြီ။' : action === 'publish' ? '2D ရလဒ် ထုတ်ပြန်ခြင်း အောင်မြင်ပါသည်။' : auto ? 'ကြိုတင်သတ်မှတ်ခြင်း အောင်မြင်ပါသည်။ သတ်မှတ်ချိန်ရောက်မှ အလိုအလျောက် ထုတ်ပြန်ပါမည်။' : 'ရလဒ် သိမ်းဆည်းခြင်း အောင်မြင်ပါသည်။';
      setNotice({ text, ok: true });
      try { await loadHistory(historyDate); } catch { setNotice({text: text + ' History ပြန်ဖတ်၍ မရသေးပါ။ LOAD DATE ပြန်နှိပ်ပါ။', ok: false}); }

    } catch (error) {
      setNotice({text: 'လုပ်ဆောင်မှု မအောင်မြင်ပါ။ SET / VALUE နှင့် အင်တာနက်ကို စစ်ဆေးပြီး ပြန်စမ်းပါ။', ok: false});

      try {
        const session = await api('admin/session');
        setAdmin(session.authenticated);
      } catch {}

    } finally {
      setBusy(false);
    }
  }

  async function logout() {

    setBusy(true);

    try {
      await api('admin/logout', {});

      setAdmin(false);
      setPassword('');
      setMessage('');

    } catch (error) {
      setMessage(error.message);

    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`app ${isAdminPage ? "admin-view" : tab === "calendar" ? "history-view" : "home-view"}`}>

      <header className="header">

        <h1 onClick={() => navigate('home')}>
          🇯🇴 JORDAN 2D
        </h1>

        <div className="header-status-group">
        {!isAdminPage && <span className="viewer-count" title="Active sessions" aria-label={`Active sessions: ${viewers ?? 'unavailable'}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>{viewers === null ? '—' : viewers.toLocaleString('en-US')}</span>}
        {!isAdminPage && admin ? (
          <button type="button" className="status admin-status" disabled={busy || !control}
            aria-label="Live ဒေတာ ဖွင့်/ပိတ်ရန်" aria-pressed={mode==='live'}
            style={paused||closed?{background:'#ce1126',color:'white'}:undefined}
            onClick={()=>changeControl({enabled:!control.enabled})}>
            {closed?'OFFLINE ●':paused?'PAUSED ●':online?'ONLINE ●':'OFFLINE ●'}
          </button>
        ) : (
          <span className="status" style={!isAdminPage && (paused||closed)?{background:'#ce1126',color:'white'}:undefined}>
            {isAdminPage?'ADMIN':closed?'OFFLINE ●':paused?'PAUSED ●':online?'ONLINE ●':'OFFLINE ●'}
          </span>
        )}

        </div>
      </header>

      <main>
        {!isAdminPage && admin && controlError && <p role="alert">{controlError}</p>}

        {!isAdminPage && tab === 'home' && (
          <>

            <section className="hero">


              <div className={`big-number${animateLive ? ' live-blink' : ''}`}>
                {closed?'OFF':visible?.result_number ?? '--'}
              </div>

              <p className="updated">
                {closed ? (autoOpen?'Jordan 2D will open at 8 AM.':'Jordan 2D is closed.') : stamp ? `${held ? '✓ ' : ''}Updatet ${stamp}` : 'Waiting for server time'}
              </p>

            </section>

            <section className={`market${animateLive ? ' live-blink' : ''}`}>

              <div>
                <span>SET</span>
                <strong>{closed?"OFF":visible?.set_value ?? "--"}</strong>
              </div>

              <div>
                <span>VALUE</span>
                <strong>{closed?"OFF":visible?.market_value ?? "--"}</strong>
              </div>

            </section>



          </>
        )}

        {!isAdminPage && tab === 'calendar' && (
          <section className="history-list">
            <div className="history-bar"><button onClick={()=>navigate('home')}>‹</button><h2>2D History</h2><input aria-label="History date" type="date" value={date} max={currentDate} onChange={e=>setDate(e.target.value)} /></div>
            {publicDays.map(day=><article className="history-day" key={day.date}><h3>{day.date.replaceAll('-','/')}</h3><section className="time-grid">{times.map((t,i)=><div className="time-card" key={t}><span>{t}</span><strong>{day.results.find(r=>Number(r.round_number)===i+1)?.result_number??'--'}</strong></div>)}</section></article>)}
            {message && <p role="status">{message}</p>}

          </section>
        )}

        {!isAdminPage &&
          tab === 'home' && (

          <section className="time-grid">

            {times.map((time, i) => {

              const result = held && visible?.result_date === currentDate && Number(visible.round_number) === i + 1
                ? visible
                : results.find(r => Number(r.round_number) === i + 1);

              return (

                <div className="time-card" key={time}>

                  <span>◷ {time}</span>

                  <strong className={
                    result ? '' : 'pending'
                  }>
                    {closed?'OFF':result?.result_number ?? '--'}
                  </strong>


                </div>

              );
            })}

          </section>

        )}


        {isAdminPage && (

          <section className="panel admin-panel">

            <h2>
              {admin ? 'ADMIN PANEL' : 'ADMIN LOGIN'}
            </h2>

            {checking ? (

              <p>Checking session...</p>

            ) : !admin ? (

              <form onSubmit={login}>

                <label>Admin Password</label>

                <input
                  type="password"
                  placeholder="Enter password"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />

                <button disabled={busy}>
                  {busy ? 'PLEASE WAIT...' : 'LOGIN'}
                </button>

              </form>

            ) : (

              <>

                <section className="admin-viewers"><span>LIVE VIEWERS</span><strong>{viewers === null ? '—' : viewers.toLocaleString('en-US')}</strong><small>Active sessions · last 30 seconds</small></section>
                <section style={{padding:12,border:'1px solid #007a3d',borderRadius:8,marginBottom:12}}>
                  <p>မနက် ၈ နာရီ အလိုအလျောက်ဖွင့်ရန်</p>
                  <button type="button" disabled={busy||!control} onClick={()=>changeControl({auto_open:!control.auto_open})} style={{background:control?.auto_open?'#007a3d':'#ce1126'}}>{control?control.auto_open?'ON — အလိုအလျောက်ဖွင့်မည်':'OFF — ကိုယ်တိုင်ဖွင့်ရမည်':'Loading...'}</button>
                  {controlError&&<p role="alert">{controlError}</p>}
                </section>
                <form onSubmit={e=>save(e, "schedule")}>

                  <label>Result Date</label>

                  <input
                    type="date"
                    value={adminDate}
                    onChange={e => setAdminDate(e.target.value)}
                    required
                  />

                  <label>Round Time</label>

                  <select
                    value={round}
                    onChange={e => setRound(e.target.value)}
                  >

                    {times.map((time, i) => (

                      <option key={time} value={i + 1}>
                        {time}
                      </option>

                    ))}

                  </select>

                  <label>SET</label>
                  <input value={setValue} onChange={e=>setSetValue(e.target.value)} inputMode="decimal" required />
                  <label>VALUE</label>
                  <input value={marketValue} onChange={e=>setMarketValue(e.target.value)} inputMode="decimal" required />
                  <label>2D Result</label>

                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{2}"
                    maxLength={2}
                    placeholder="00 - 99"
                    value={computed}
                    readOnly
                    required
                  />

                  <button disabled={busy}>
                    {busy ? 'SAVING...' : 'SAVE SCHEDULE'}
                  </button>

                  <label><input type="checkbox" checked={auto} onChange={e=>{setAuto(e.target.checked);setNotice({text:e.target.checked ? "Auto Publish ဖွင့်ထားပါသည်။ SAVE SCHEDULE နှိပ်၍ သိမ်းဆည်းပါ။" : "Auto Publish ပိတ်ထားပါသည်။ SAVE SCHEDULE နှိပ်၍ သိမ်းဆည်းပါ။",ok:true});}} /> Auto Publish</label>
                  <button type="button" disabled={busy} onClick={e=>save(e,'publish')}>PUBLISH NOW</button>
                  <button type="button" disabled={busy} onClick={e=>save(e,'undo')}>UNDO PUBLISH</button>
                  {notice && <div role="status" aria-live="polite" style={{padding: '12px', marginTop: '12px', borderRadius: '8px', background: notice.ok ? '#e8f5e9' : '#fdecec', color: notice.ok ? '#007a3d' : '#a51d2d', fontWeight: 600}}>{notice.text}</div>}
                </form>
                <section className="history-editor">
                  <h2>History / Date Results</h2>
                  <label htmlFor="history-result-date">Result Date</label>
                  <input id="history-result-date" type="date" value={historyDate} onChange={e=>setHistoryDate(e.target.value)} />
                  <button className="load-date" disabled={busy} onClick={()=>loadHistory(historyDate).catch(e=>setMessage(e.message))}>Load Date</button>
                  <section className="history-editor-grid">
                    {times.map((t,i)=>{const r=history.find(x=>Number(x.round_number)===i+1); return <div className="history-editor-round" key={t}><span>{t}</span><input aria-label={t+' simulated 2D result'} placeholder={r?.result_number??'--'} inputMode="numeric" maxLength={2} disabled={busy || historyDate>=today()} value={drafts[i+1]??''} onChange={e=>setDrafts(old=>({...old,[i+1]:e.target.value.replace(/[^0-9]/g,'').slice(0,2)}))}/></div>})}
                  </section>
                  <button className="load-date" disabled={busy || historyDate>=today()} onClick={saveRounds}>Save 8 Rounds</button>
                  <p className="history-editor-note">Simulated results · Past dates only</p>
                </section>
                <p>Live crypto feed configured</p>
                <button type="button" onClick={()=>window.location.assign("/")}>User App သို့ သွားရန်</button>

                <button
                  disabled={busy}
                  onClick={logout}
                  style={{ background: '#ce1126' }}
                >
                  အကောင့်မှ ထွက်ရန်
                </button>

              </>

            )}

            <p role="status">{message}</p>

          </section>

        )}

        {!isAdminPage && (

          <nav className="navigation">

            <button onClick={() => navigate('home')}>
              HOME
            </button>

            <button onClick={() => navigate('calendar')}>
              2D HISTORY
            </button>

          </nav>

        )}

        {!isAdminPage && admin && <button type="button" className="admin-return" onClick={()=>window.location.assign("/admin")}>Admin Panel သို့ ပြန်သွားရန်</button>}
      </main>

      <footer>

        🇯🇴 JORDAN 2D

        <div className="flag-stripe" />

      </footer>

    </div>
  );
}
