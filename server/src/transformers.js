// Demo transformers in Yerevan (coordinates are approximate, not real facilities).
// ratedA — rated current (400 kVA, 0.4 kV ≈ 577 A), factor — how heavily loaded the district is.
// DEMO is meant for a real ESP32 sensor: ratedA = 10 A, so a kettle (~9 A) is clearly visible.
module.exports = [
  { id: 'TP-101', name: 'TP-101', district: 'Kentron', lat: 40.1812, lng: 44.5136, homes: 180, ratedA: 577, factor: 0.78 },
  { id: 'TP-102', name: 'TP-102', district: 'Kentron', lat: 40.1765, lng: 44.5040, homes: 150, ratedA: 577, factor: 0.72 },
  { id: 'TP-103', name: 'TP-103', district: 'Arabkir', lat: 40.2050, lng: 44.5050, homes: 200, ratedA: 577, factor: 0.85 },
  { id: 'TP-104', name: 'TP-104', district: 'Arabkir', lat: 40.1985, lng: 44.5150, homes: 120, ratedA: 577, factor: 0.70 },
  { id: 'TP-105', name: 'TP-105', district: 'Ajapnyak', lat: 40.2000, lng: 44.4700, homes: 190, ratedA: 577, factor: 0.80 },
  { id: 'TP-106', name: 'TP-106', district: 'Davtashen', lat: 40.2270, lng: 44.4850, homes: 160, ratedA: 577, factor: 0.76 },
  { id: 'TP-107', name: 'TP-107', district: 'Erebuni', lat: 40.1450, lng: 44.5350, homes: 210, ratedA: 577, factor: 1.00 },
  { id: 'TP-108', name: 'TP-108', district: 'Malatia-Sebastia', lat: 40.1700, lng: 44.4500, homes: 230, ratedA: 577, factor: 0.88 },
  { id: 'TP-109', name: 'TP-109', district: 'Malatia-Sebastia', lat: 40.1640, lng: 44.4620, homes: 140, ratedA: 577, factor: 0.74 },
  { id: 'TP-110', name: 'TP-110', district: 'Nor Nork', lat: 40.1980, lng: 44.5600, homes: 220, ratedA: 577, factor: 0.82 },
  { id: 'TP-111', name: 'TP-111', district: 'Nor Nork', lat: 40.1910, lng: 44.5700, homes: 170, ratedA: 577, factor: 0.75 },
  { id: 'TP-112', name: 'TP-112', district: 'Shengavit', lat: 40.1500, lng: 44.4900, homes: 190, ratedA: 577, factor: 0.79 },
  { id: 'TP-113', name: 'TP-113', district: 'Shengavit', lat: 40.1560, lng: 44.4780, homes: 240, ratedA: 577, factor: 1.12 },
  { id: 'TP-114', name: 'TP-114', district: 'Kanaker-Zeytun', lat: 40.2150, lng: 44.5350, homes: 160, ratedA: 577, factor: 0.73 },
  { id: 'TP-115', name: 'TP-115', district: 'Avan', lat: 40.2200, lng: 44.5800, homes: 180, ratedA: 577, factor: 0.77 },
  { id: 'TP-116', name: 'TP-116', district: 'Nork-Marash', lat: 40.1880, lng: 44.5350, homes: 90, ratedA: 577, factor: 0.68 },
  { id: 'TP-117', name: 'TP-117', district: 'Nubarashen', lat: 40.1100, lng: 44.5400, homes: 110, ratedA: 577, factor: 0.71 },
  { id: 'TP-118', name: 'TP-118', district: 'Erebuni', lat: 40.1380, lng: 44.5200, homes: 8, ratedA: 577, factor: 0.60 },
  { id: 'DEMO', name: 'DEMO (ESP32)', district: 'Kentron', lat: 40.1870, lng: 44.5210, homes: 0, ratedA: 10, factor: 0.55 },
];
