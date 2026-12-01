import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { installLedger } from './privacy/ledger.js';
import './index.css';

// Install the network interceptor before anything can make a request.
installLedger();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
