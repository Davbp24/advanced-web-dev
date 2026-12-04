import './assets/main.css';
import './assets/globals.css';

import { StrictMode } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import Schedule from './Schedule';
import SignIn from './SignIn';
import Management from './Management';
import Employees from './Employees'
import Error404 from './Error404'
import RequireSignIn from './components/RequireSignIn'

createRoot(document.getElementById('root')).render(
  
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<SignIn />} />
        <Route path="/management" element={<RequireSignIn><Management /></RequireSignIn>} />
        <Route path="/employees" element={<RequireSignIn><Employees /></RequireSignIn>} />
        <Route path ="/schedule" element={<RequireSignIn><Schedule /></RequireSignIn>} />
        <Route path="*" element={<Error404 />} />
      </Routes>
    </HashRouter>
  </StrictMode>
)
