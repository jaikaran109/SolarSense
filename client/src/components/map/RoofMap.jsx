import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import * as turf from '@turf/turf';
import {
  MapPin,
  RotateCcw,
  Undo2,
  Check,
  Search,
  Layers,
  Sparkles,
  Info,
  Maximize2,
  Eye,
  Crosshair,
  Loader2,
  Navigation,
  X
} from 'lucide-react';

const DEFAULT_CENTER = [27.18, 78.02]; // Agra
const DEFAULT_ZOOM = 18;

const CITIES = [
  { name: 'Agra', lat: 27.18, lon: 78.02 },
  { name: 'Delhi NCR', lat: 28.6139, lon: 77.209 },
  { name: 'Noida', lat: 28.5355, lon: 77.391 },
  { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  { name: 'Mumbai', lat: 19.076, lon: 72.8777 },
  { name: 'Jaipur', lat: 26.9124, lon: 75.7873 },
  { name: 'Hyderabad', lat: 17.385, lon: 78.4867 },
  { name: 'Pune', lat: 18.5204, lon: 73.8567 },
  { name: 'Lucknow', lat: 26.8467, lon: 80.9462 },
  { name: 'Gorakhpur', lat: 26.7606, lon: 83.3732 }
];

const PRESET_SHAPES = [
  { label: 'Terrace (18 m²)', area: 18, radiusMeters: 2.4 },
  { label: 'Standard (32 m²)', area: 32, radiusMeters: 3.2 },
  { label: 'Spacious (55 m²)', area: 55, radiusMeters: 4.2 },
  { label: 'Large Villa (90 m²)', area: 90, radiusMeters: 5.4 }
];

export default function RoofMap({ onAreaCalculated, initialArea = 0 }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const polygonLayerRef = useRef(null);
  const markersGroupRef = useRef(null);
  const tileLayerRef = useRef(null);
  const searchMarkerRef = useRef(null);

  const [points, setPoints] = useState([]);
  const [area, setArea] = useState(initialArea);
  const [isFinalized, setIsFinalized] = useState(initialArea > 0);
  const [activeLayer, setActiveLayer] = useState('satellite'); // 'satellite' | 'street'
  const [searchQuery, setSearchQuery] = useState('');
  const [searchError, setSearchError] = useState('');
  const [searchSuccess, setSearchSuccess] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [drawMode, setDrawMode] = useState(true);

  // Keep a stable ref to onAreaCalculated callback to avoid re-triggering map useEffect
  const onAreaCalculatedRef = useRef(onAreaCalculated);
  useEffect(() => {
    onAreaCalculatedRef.current = onAreaCalculated;
  }, [onAreaCalculated]);

  // Recalculate area via Turf.js
  const computeAndBroadcastArea = useCallback((pts) => {
    if (!pts || pts.length < 3) {
      setArea(0);
      setIsFinalized(false);
      if (onAreaCalculatedRef.current) onAreaCalculatedRef.current(0);
      return;
    }

    try {
      // Turf expects [longitude, latitude] and first == last
      const coordinates = pts.map(p => [p.lng, p.lat]);
      coordinates.push([pts[0].lng, pts[0].lat]); // close ring

      const polygon = turf.polygon([coordinates]);
      const calculatedM2 = Number(turf.area(polygon).toFixed(1));
      
      setArea(calculatedM2);
      setIsFinalized(true);
      if (onAreaCalculatedRef.current) onAreaCalculatedRef.current(calculatedM2);
    } catch (err) {
      console.warn('Error calculating turf area:', err);
    }
  }, []);

  // Initialize Leaflet Map Once
  useEffect(() => {
    if (mapRef.current || !mapContainerRef.current) return;

    // Create Map with native zoom 19-20 support
    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      maxZoom: 20,
      zoomControl: false,
      attributionControl: false
    });

    // Add Zoom Control at top right
    L.control.zoom({ position: 'topright' }).addTo(map);

    // Natural High-Resolution Google Satellite Layer (Native Zoom 19-20)
    const satelliteLayer = L.tileLayer(
      'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      {
        maxZoom: 20,
        maxNativeZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        crossOrigin: true
      }
    ).addTo(map);
    tileLayerRef.current = satelliteLayer;

    // Layer groups for markers & polygon
    const polygonGroup = L.featureGroup().addTo(map);
    const markersGroup = L.featureGroup().addTo(map);
    polygonLayerRef.current = polygonGroup;
    markersGroupRef.current = markersGroup;

    mapRef.current = map;

    // Click handler to drop rooftop points
    map.on('click', (e) => {
      setPoints((prev) => {
        const nextPoints = [...prev, { lat: e.latlng.lat, lng: e.latlng.lng }];
        return nextPoints;
      });
    });

    // Ensure map container size is accurate after render
    setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update Polygon & Markers whenever `points` changes
  useEffect(() => {
    if (!mapRef.current || !polygonLayerRef.current || !markersGroupRef.current) return;

    polygonLayerRef.current.clearLayers();
    markersGroupRef.current.clearLayers();

    if (points.length === 0) {
      computeAndBroadcastArea([]);
      return;
    }

    // Add custom number markers for vertices
    points.forEach((pt, index) => {
      const isFirst = index === 0;
      const isLast = index === points.length - 1;

      const markerHtml = `
        <div style="
          background: ${isFirst ? '#10b981' : isLast ? '#06b6d4' : '#0f172a'};
          color: white;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          font-weight: bold;
          border: 2px solid white;
          box-shadow: 0 2px 6px rgba(0,0,0,0.4);
        ">
          ${index + 1}
        </div>
      `;

      const customIcon = L.divIcon({
        html: markerHtml,
        className: 'custom-roof-marker',
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });

      const marker = L.marker([pt.lat, pt.lng], { icon: customIcon });
      markersGroupRef.current.addLayer(marker);
    });

    // Draw connecting lines or completed polygon
    const latLngs = points.map(p => [p.lat, p.lng]);

    if (points.length >= 3) {
      const poly = L.polygon(latLngs, {
        color: '#10b981',
        weight: 3,
        opacity: 0.9,
        fillColor: '#10b981',
        fillOpacity: 0.35,
        dashArray: '4, 6'
      });
      polygonLayerRef.current.addLayer(poly);
      computeAndBroadcastArea(points);
    } else if (points.length === 2) {
      const line = L.polyline(latLngs, {
        color: '#10b981',
        weight: 3,
        dashArray: '4, 4'
      });
      polygonLayerRef.current.addLayer(line);
      computeAndBroadcastArea([]);
    }
  }, [points, computeAndBroadcastArea]);

  // Switch Tile Layer (Satellite vs Street)
  const handleLayerChange = (type) => {
    if (!mapRef.current) return;
    setActiveLayer(type);

    if (tileLayerRef.current) {
      mapRef.current.removeLayer(tileLayerRef.current);
    }

    if (type === 'satellite') {
      tileLayerRef.current = L.tileLayer(
        'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
        {
          maxZoom: 20,
          maxNativeZoom: 20,
          subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
          crossOrigin: true
        }
      ).addTo(mapRef.current);
    } else {
      tileLayerRef.current = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 20 }
      ).addTo(mapRef.current);
    }
  };

  // Undo Last Point
  const handleUndo = () => {
    if (points.length === 0) return;
    const nextPoints = points.slice(0, -1);
    setPoints(nextPoints);
  };

  // Clear Roof Polygon & search markers
  const handleClear = () => {
    setPoints([]);
    setArea(0);
    setIsFinalized(false);
    setSearchError('');
    setSearchSuccess('');
    if (searchMarkerRef.current && mapRef.current) {
      mapRef.current.removeLayer(searchMarkerRef.current);
      searchMarkerRef.current = null;
    }
    if (onAreaCalculatedRef.current) onAreaCalculatedRef.current(0);
  };

  // Apply Quick Rooftop Preset
  const handleApplyPreset = (preset) => {
    if (!mapRef.current) return;
    const center = mapRef.current.getCenter();
    const lat = center.lat;
    const lng = center.lng;

    // Convert meters to approximate lat/lng offset
    const latOffset = (preset.radiusMeters / 111320);
    const lngOffset = (preset.radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180)));

    const rectPoints = [
      { lat: lat + latOffset, lng: lng - lngOffset },
      { lat: lat + latOffset, lng: lng + lngOffset },
      { lat: lat - latOffset, lng: lng + lngOffset },
      { lat: lat - latOffset, lng: lng - lngOffset }
    ];

    setPoints(rectPoints);
  };

  // Pre-configured Known Indian Institutes, Colleges & Localities (Option A smart resolver)
  const KNOWN_ALIASES = [
    {
      regex: /gla\s*(univ(ersity)?)?|gla.*mathura/i,
      lat: 27.6055,
      lon: 77.5935,
      label: 'GLA University Campus (NH-19 Chaumuhan), Mathura'
    },
    {
      regex: /sanskriti\s*(univ(ersity)?)?.*(chhata|mathura)?/i,
      lat: 27.6888,
      lon: 77.5184,
      label: 'Sanskriti University (NH-19 Chhata), Mathura'
    },
    {
      regex: /(mmm(ut)?|madan\s+mohan\s+malaviya)\s*(eng(ineering)?\s*college|univ(ersity)?(\s*of\s*tech(nology)?)?)?/i,
      lat: 26.7314,
      lon: 83.4373,
      label: 'MMMUT Campus (Madan Mohan Malaviya University of Tech), Gorakhpur'
    },
    {
      regex: /singh[a]?ri[y]?a.*gorakhpur/i,
      lat: 26.7358,
      lon: 83.4425,
      label: 'Singharia (near MMMUT / Deoria Bypass Rd), Gorakhpur'
    },
    {
      regex: /hbt[iu]|harcourt\s+butler/i,
      lat: 26.4950,
      lon: 80.3015,
      label: 'HBTU Kanpur'
    },
    {
      regex: /knit\s*(sultanpur)?/i,
      lat: 26.2917,
      lon: 82.0818,
      label: 'KNIT Sultanpur'
    },
    {
      regex: /iit\s*(kanpur|k)/i,
      lat: 26.5123,
      lon: 80.2329,
      label: 'IIT Kanpur'
    },
    {
      regex: /iit\s*(delhi|d)/i,
      lat: 28.5450,
      lon: 77.1926,
      label: 'IIT Delhi'
    },
    {
      regex: /iit\s*(bombay|mumbai|b)/i,
      lat: 19.1334,
      lon: 72.9133,
      label: 'IIT Bombay'
    },
    {
      regex: /iit\s*(bhu|varanasi)/i,
      lat: 25.2623,
      lon: 82.9893,
      label: 'IIT (BHU) Varanasi'
    }
  ];

  // Helper to detect coordinates or Google Maps share links
  const extractCoordinates = (query) => {
    // Matches @lat,lon or q=lat,lon from Google Maps URLs
    const urlMatch = query.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || query.match(/q=(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (urlMatch) {
      return {
        lat: parseFloat(urlMatch[1]),
        lon: parseFloat(urlMatch[2]),
        label: `Coordinates: ${urlMatch[1]}, ${urlMatch[2]}`
      };
    }
    // Matches plain "lat, lon" (e.g. 26.7314, 83.4373)
    const plainCoord = query.match(/^(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)$/);
    if (plainCoord) {
      return {
        lat: parseFloat(plainCoord[1]),
        lon: parseFloat(plainCoord[3]),
        label: `Coordinates: ${plainCoord[1]}, ${plainCoord[3]}`
      };
    }
    return null;
  };

  // 1. GPS "Use Current Location" (1-Click Rooftop Jump)
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setSearchError('Geolocation is not supported by your browser.');
      return;
    }

    setSearchError('');
    setSearchSuccess('');
    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const { latitude, longitude, accuracy } = position.coords;

        if (mapRef.current) {
          // Native zoom 19 directly onto rooftop (1:1 crisp pixels)
          mapRef.current.flyTo([latitude, longitude], 19, { duration: 1.5 });

          if (searchMarkerRef.current) {
            mapRef.current.removeLayer(searchMarkerRef.current);
            searchMarkerRef.current = null;
          }

          const gpsIcon = L.divIcon({
            html: `
              <div style="position:relative;display:flex;flex-direction:column;align-items:center;">
                <div style="background:#059669;color:white;padding:5px 12px;border-radius:20px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(5,150,105,0.5);border:2px solid white;display:flex;align-items:center;gap:6px;">
                  <span style="display:inline-block;width:8px;height:8px;background:#34d399;border-radius:50%;box-shadow:0 0 8px #34d399;"></span>
                  <span>📍 Your Location</span>
                </div>
                <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #059669;"></div>
              </div>
            `,
            className: 'gps-user-marker',
            iconSize: [180, 40],
            iconAnchor: [90, 40]
          });

          const marker = L.marker([latitude, longitude], { icon: gpsIcon }).addTo(mapRef.current);
          marker.bindPopup(
            `<div style="font-size:12px;font-weight:bold;color:#0f172a;">📍 Device Location</div>
             <div style="font-size:11px;color:#64748b;margin-top:2px;">Estimated accuracy: ±${Math.round(accuracy)}m. Drag map to adjust or click rooftop corners to mark solar panels.</div>`
          ).openPopup();
          searchMarkerRef.current = marker;

          if (accuracy > 150) {
            setSearchSuccess(`Located approximate area (±${Math.round(accuracy)}m). Tip: If on laptop/PC, search colony name or paste coordinates for exact building.`);
          } else {
            setSearchSuccess(`Located position (±${Math.round(accuracy)}m). Click on your rooftop to trace!`);
          }
        }
      },
      (err) => {
        setIsLocating(false);
        console.warn('Geolocation error:', err);
        if (err.code === 1) {
          setSearchError('Location access was denied. Please allow location permissions in your browser or type your address.');
        } else if (err.code === 2) {
          setSearchError('Position unavailable. Please search by colony or landmark.');
        } else if (err.code === 3) {
          setSearchError('GPS request timed out. Please try again.');
        } else {
          setSearchError('Unable to detect location. Try manual search.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );
  };

  // 2. Smart Multi-Engine Search (Direct Coords + Aliases + Photon + Nominatim)
  const handleSearch = async (e) => {
    e.preventDefault();
    setSearchError('');
    setSearchSuccess('');
    const rawQuery = searchQuery.trim();
    if (!rawQuery) return;

    setIsSearching(true);

    try {
      let foundLat = null;
      let foundLon = null;
      let foundLabel = '';
      let isFallbackArea = false;

      // Stage A: Direct Coordinates or Google Maps Share Link
      const coords = extractCoordinates(rawQuery);
      if (coords) {
        foundLat = coords.lat;
        foundLon = coords.lon;
        foundLabel = coords.label;
      }

      // Stage B: Known Colleges, Universities & Neighborhood Aliases
      if (!foundLat) {
        for (const alias of KNOWN_ALIASES) {
          if (alias.regex.test(rawQuery)) {
            foundLat = alias.lat;
            foundLon = alias.lon;
            foundLabel = alias.label;
            break;
          }
        }
      }

      // Stage C: Clean Query for Open Geocoders
      // Strip confusing local prefix descriptions like "67h behind", "near", etc.
      let cleanQuery = rawQuery
        .replace(/^(plot\s*(no\.?)?|house\s*(no\.?)?|flat\s*(no\.?)?|h\.?\s*no\.?)\s*[\w\d\-\/]+/i, '')
        .replace(/^[\w\d\-\/]+(\s*behind|\s*near|\s*opp(osite)?|\s*beside|\s*in\s*front\s*of)\s*/i, '')
        .replace(/,\s*india\s*$/i, '')
        .trim()
        .replace(/\s+/g, ' ');

      // Stage D: Photon Komoot (Elasticsearch OSM - excels at landmarks and conversational Indian queries)
      if (!foundLat) {
        try {
          const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleanQuery)}&limit=3`;
          const res = await fetch(photonUrl);
          if (res.ok) {
            const data = await res.json();
            if (data && data.features && data.features.length > 0) {
              const feat = data.features[0];
              const [lon, lat] = feat.geometry.coordinates;
              foundLon = lon;
              foundLat = lat;
              const p = feat.properties;
              foundLabel = [p.name, p.city || p.district || p.county, p.state].filter(Boolean).join(', ');
            }
          }
        } catch (err) {
          console.warn('Photon lookup note:', err);
        }
      }

      // Stage E: OpenStreetMap Nominatim with clean query
      if (!foundLat) {
        try {
          const nomQuery = cleanQuery + (/, india$/i.test(cleanQuery) ? '' : ', India');
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(nomQuery)}&limit=1`;
          const res = await fetch(nomUrl, { headers: { 'Accept-Language': 'en' } });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
              foundLat = parseFloat(data[0].lat);
              foundLon = parseFloat(data[0].lon);
              foundLabel = data[0].display_name;
            }
          }
        } catch (err) {
          console.warn('Nominatim lookup note:', err);
        }
      }

      // Stage F: Progressive Locality Fallback (for detailed addresses)
      if (!foundLat) {
        const parts = cleanQuery.split(',').map(p => p.trim()).filter(Boolean);
        if (parts.length > 1) {
          for (let i = 1; i < parts.length; i++) {
            const subQuery = parts.slice(i).join(', ');
            try {
              const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(subQuery)}&limit=1`;
              const res = await fetch(photonUrl);
              if (res.ok) {
                const data = await res.json();
                if (data && data.features && data.features.length > 0) {
                  const feat = data.features[0];
                  const [lon, lat] = feat.geometry.coordinates;
                  foundLon = lon;
                  foundLat = lat;
                  const p = feat.properties;
                  foundLabel = [p.name, p.city || p.district || p.county, p.state].filter(Boolean).join(', ');
                  isFallbackArea = true;
                  break;
                }
              }
            } catch (err) {}
          }
        }
      }

      if (foundLat && foundLon && mapRef.current) {
        // High zoom 19 for crisp rooftop resolution on satellite
        mapRef.current.flyTo([foundLat, foundLon], 19, { duration: 1.5 });

        if (searchMarkerRef.current) {
          mapRef.current.removeLayer(searchMarkerRef.current);
          searchMarkerRef.current = null;
        }

        const pinHtml = `
          <div style="position:relative;display:flex;flex-direction:column;align-items:center;">
            <div style="background:#0f766e;color:white;padding:5px 12px;border-radius:20px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(15,118,110,0.5);border:2px solid white;display:flex;align-items:center;gap:6px;">
              <span>📍</span> <span>${foundLabel.length > 36 ? foundLabel.slice(0, 36) + '...' : foundLabel}</span>
            </div>
            <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #0f766e;"></div>
          </div>
        `;
        const pinIcon = L.divIcon({
          html: pinHtml,
          className: 'search-location-pin',
          iconSize: [220, 40],
          iconAnchor: [110, 40]
        });

        const newMarker = L.marker([foundLat, foundLon], { icon: pinIcon }).addTo(mapRef.current);
        newMarker.bindPopup(
          `<div style="font-size:12px;font-weight:bold;color:#0f172a;">📍 ${foundLabel}</div><div style="font-size:11px;color:#64748b;margin-top:2px;">Click corners on your rooftop to trace solar panels.</div>`
        ).openPopup();
        searchMarkerRef.current = newMarker;

        if (isFallbackArea) {
          setSearchSuccess(`Located nearest area: ${foundLabel}. Zoom in to find your exact building.`);
        } else {
          setSearchSuccess(`Located: ${foundLabel}`);
        }
      } else {
        setSearchError('Location not found. Try searching by landmark, colony name, or PIN code (or paste Google Maps link).');
      }
    } catch (err) {
      console.error('Search error:', err);
      setSearchError('Search service temporarily unavailable. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  // Quick City Navigation
  const handleFlyToCity = (lat, lon) => {
    if (mapRef.current) {
      setSearchError('');
      setSearchSuccess('');
      if (searchMarkerRef.current) {
        mapRef.current.removeLayer(searchMarkerRef.current);
        searchMarkerRef.current = null;
      }
      mapRef.current.flyTo([lat, lon], 18, { duration: 1.2 });
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden flex flex-col">
      {/* Top Search & Controls Bar */}
      <div className="p-4 bg-slate-900 text-white border-b border-slate-800 space-y-3">
        {/* Search Form + GPS Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <form onSubmit={handleSearch} className="flex-1 relative flex items-center">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search college, colony, PIN, or paste coords / Google Maps link (e.g., MMMUT Gorakhpur, 26.73, 83.43)..."
              className="w-full pl-9 pr-28 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-20 text-slate-400 hover:text-white p-1"
                title="Clear input"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="submit"
              disabled={isSearching || !searchQuery.trim()}
              className="absolute right-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Locating...</span>
                </>
              ) : (
                'Search'
              )}
            </button>
          </form>

          {/* Action Buttons: GPS Current Location + Layer Switcher */}
          <div className="flex items-center gap-2 self-end sm:self-auto">
            {/* GPS Locate Me Button */}
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocating}
              title="Use Current Device GPS Location"
              className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
            >
              {isLocating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  <span>GPS Locating...</span>
                </>
              ) : (
                <>
                  <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
                  <span>My Location</span>
                </>
              )}
            </button>

            {/* Map Layer Switcher */}
            <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => handleLayerChange('satellite')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeLayer === 'satellite'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                🛰️ Satellite
              </button>
              <button
                type="button"
                onClick={() => handleLayerChange('street')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeLayer === 'street'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                🗺️ Street
              </button>
            </div>
          </div>
        </div>

        {/* Feedback Alerts: Success or Error */}
        {searchSuccess && (
          <p className="text-xs text-emerald-400 font-medium flex items-center gap-1.5 animate-fade-in bg-emerald-950/40 px-3 py-1.5 rounded-lg border border-emerald-800/60">
            <Check className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
            <span>{searchSuccess}</span>
          </p>
        )}
        {searchError && (
          <p className="text-xs text-rose-400 font-medium flex items-center gap-1.5 animate-fade-in bg-rose-950/40 px-3 py-1.5 rounded-lg border border-rose-800/60">
            <Info className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
            <span>{searchError}</span>
          </p>
        )}

        {/* Quick Indian Cities */}
        <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap scrollbar-none pt-1">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
            <MapPin className="w-3 h-3 text-emerald-400" /> Jump to:
          </span>
          {CITIES.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => handleFlyToCity(c.lat, c.lon)}
              className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium border border-slate-700/60 transition-colors"
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Map Display Container */}
      <div className="relative">
        <div
          ref={mapContainerRef}
          style={{ width: '100%', height: '480px' }}
          className="z-0 bg-slate-950"
        />

        {/* Floating Drawing Guide Overlay */}
        <div className="absolute top-3 left-3 z-[400] bg-slate-900/90 backdrop-blur-md text-white px-3.5 py-2 rounded-2xl border border-slate-700 shadow-xl max-w-xs text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-emerald-400 text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Interactive Roof Tracing</span>
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            {points.length === 0
              ? 'Click anywhere on your rooftop to drop Corner 1.'
              : points.length < 3
              ? `Corner ${points.length} placed. Click ${3 - points.length} more corner(s) to close the shape.`
              : `Boundary active (${points.length} corners marked). Area computed via Turf.js.`}
          </p>
        </div>

        {/* Floating Action Controls */}
        <div className="absolute bottom-4 right-4 z-[400] flex items-center gap-2 bg-slate-900/90 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700 shadow-2xl">
          <button
            type="button"
            onClick={handleUndo}
            disabled={points.length === 0}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Undo Last Corner"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={points.length === 0}
            className="px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900 text-rose-300 hover:text-white disabled:opacity-40 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer border border-rose-800/40"
            title="Clear Boundary"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Preset Rooftop Quick Selection & Output Bar */}
      <div className="p-4 bg-slate-900 text-white border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        {/* Quick Rooftop Presets */}
        <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
            Quick Presets:
          </span>
          {PRESET_SHAPES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => handleApplyPreset(preset)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-emerald-950 hover:text-emerald-300 hover:border-emerald-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-all cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Live Calculated Area Output */}
        <div className="flex items-center gap-3 self-end sm:self-auto bg-slate-800/90 px-4 py-2 rounded-2xl border border-slate-700">
          <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
              Marked Usable Area (Turf.js)
            </span>
            <div className="text-lg sm:text-xl font-black text-emerald-400">
              {area > 0 ? `${area.toFixed(1)} m²` : '0.0 m²'}
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                (≈ {(area * 10.7639).toFixed(0)} sq ft)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
