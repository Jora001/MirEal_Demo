import { Routes, Route, Navigate } from 'react-router-dom';
import Header from './components/Header.jsx';
import MapPage from './pages/MapPage.jsx';
import AlertsPage from './pages/AlertsPage.jsx';
import IncidentsPage from './pages/IncidentsPage.jsx';
import ForecastPage from './pages/ForecastPage.jsx';
import TransformersPage from './pages/TransformersPage.jsx';
import OpenDataPage from './pages/OpenDataPage.jsx';

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<MapPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/incidents" element={<IncidentsPage />} />
        <Route path="/forecast" element={<ForecastPage />} />
        <Route path="/transformers" element={<TransformersPage />} />
        <Route path="/open" element={<OpenDataPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
