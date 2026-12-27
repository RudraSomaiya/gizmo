import React from 'react'
import ReactDOM from 'react-dom/client'
import Dock from './Dock'
import './Dock.css'
import { ErrorBoundary } from "./components/ErrorBoundary";

document.addEventListener('contextmenu', (e) => e.preventDefault());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary name="dock"><Dock /></ErrorBoundary>
  </React.StrictMode>,
)
