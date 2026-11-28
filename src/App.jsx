
import React, { useState } from 'react';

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

export default function App() {
  const [activeTab, setActiveTab] = useState('home');

  return (
    <div className="app">
      <header className="header">
        <div className="flag">
          <span className="black"></span>
          <span className="white"></span>
          <span className="green"></span>
          <span className="red"></span>
        </div>
        <h1>JORDAN 2D</h1>
        <p>2D RESULT APPLICATION</p>
      </header>

      <nav className="navigation">
        <button onClick={() => setActiveTab('home')}>Home</button>
        <button onClick={() => setActiveTab('calendar')}>Calendar</button>
        <button onClick={() => setActiveTab('admin')}>Admin</button>
      </nav>

      <main className="content">
        {activeTab === 'home' && (
          <>
            <h2>2D RESULTS</h2>
            <p className="subtitle">
              Myanmar Time (UTC+6:30)
            </p>

            <div className="result-card">
              <p>Latest 2D Result</p>
              <strong>--</strong>
              <span>Waiting for result</span>
            </div>

            <h3>DAILY SCHEDULE</h3>

            <div className="time-grid">
              {times.map((time, index) => (
                <div className="time-card" key={time}>
                  <span>ROUND {index + 1}</span>
                  <strong>{time}</strong>
                  <b>--</b>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'calendar' && (
          <section className="panel">
            <h2>2D CALENDAR</h2>
            <p>နေ့စဉ် 2D ရလဒ်မှတ်တမ်း</p>
            <p>မှတ်တမ်းများ မရှိသေးပါ။</p>
          </section>
        )}

        {activeTab === 'admin' && (
          <section className="panel">
            <h2>ADMIN PANEL</h2>
            <p>Admin စနစ်ကို နောက်အဆင့်မှာ တည်ဆောက်မယ်။</p>
          </section>
        )}
      </main>

      <footer>
        <p>🇯🇴 JORDAN 2D</p>
        <small>Powered by Jordan 2D</small>
      </footer>
    </div>
  );
}
