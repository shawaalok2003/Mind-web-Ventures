"use client"

import React, { useEffect, useRef, forwardRef, useImperativeHandle, useCallback, useState } from 'react'

// Leaflet will be loaded from CDN
declare global {
  interface Window {
    L: any;
  }
}

interface ColorRule {
  id: string
  operator: string
  value: number
  color: string
  label: string
}

interface DrawnPolygon {
  id: string
  name: string
  points: Array<{ lat: number; lng: number }>
  color: string
  dataSource: string
  field: string
  rules: ColorRule[]
  createdAt: number
  isVisible: boolean
}

interface MapComponentProps {
  center: [number, number]
  zoom: number
  isDrawingMode: boolean
  drawnPolygons: DrawnPolygon[]
  selectedPolygon: string | null
  onPolygonComplete: (points: Array<{ lat: number; lng: number }>) => void
  onPolygonSelect: (id: string | null) => void
  onMapMove: (center: [number, number]) => void
  onMapZoom: (zoom: number) => void
  colorRules: ColorRule[]
  polygonValues: Record<string, number | null> // API-driven average values per polygon
}

const MapComponent = forwardRef<any, MapComponentProps>(({
  center,
  zoom,
  isDrawingMode,
  drawnPolygons,
  selectedPolygon,
  onPolygonComplete,
  onPolygonSelect,
  onMapMove,
  onMapZoom,
  colorRules,
  polygonValues
}, ref) => {
  const mapRef = useRef<any>(null)
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const drawingPointsRef = useRef<Array<{ lat: number; lng: number }>>([])
  const drawingMarkersRef = useRef<any[]>([])
  const drawingLineRef = useRef<any>(null)
  const polygonLayersRef = useRef<Map<string, any>>(new Map())
  const leafletLoadedRef = useRef(false)
  const mapInitializedRef = useRef(false)
  const [drawingPointsCount, setDrawingPointsCount] = useState(0)

  useImperativeHandle(ref, () => ({
    getMap: () => mapRef.current,
    flyTo: (latlng: [number, number], zoom?: number) => {
      if (mapRef.current) {
        mapRef.current.flyTo(latlng, zoom || mapRef.current.getZoom())
      }
    }
  }))

  // Load Leaflet from CDN - only once
  useEffect(() => {
    if (leafletLoadedRef.current) return

    const loadLeaflet = async () => {
      // Load CSS
      const cssLink = document.createElement('link')
      cssLink.rel = 'stylesheet'
      cssLink.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      cssLink.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='
      cssLink.crossOrigin = ''
      document.head.appendChild(cssLink)

      // Load JavaScript
      return new Promise((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
        script.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='
        script.crossOrigin = ''
        script.onload = () => {
          // Fix for default markers
          if (window.L) {
            delete (window.L.Icon.Default.prototype as any)._getIconUrl
            window.L.Icon.Default.mergeOptions({
              iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
              iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
              shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
            })
          }
          leafletLoadedRef.current = true
          resolve(true)
        }
        script.onerror = reject
        document.head.appendChild(script)
      })
    }

    loadLeaflet().catch(console.error)
  }, [])

  // Initialize map - only once when Leaflet is loaded
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current || !leafletLoadedRef.current || !window.L || mapInitializedRef.current) return

    const L = window.L
    const map = L.map(mapContainerRef.current, {
      center,
      zoom,
      zoomControl: true,
      attributionControl: true
    })

    // Add tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map)

    // Map event listeners
    const handleMoveEnd = () => {
      const c = map.getCenter()
      onMapMove([c.lat, c.lng])
    }
    const handleZoomEnd = () => {
      onMapZoom(map.getZoom())
    }
    map.on('moveend', handleMoveEnd)
    map.on('zoomend', handleZoomEnd)

    mapRef.current = map
    mapInitializedRef.current = true

    return () => {
      if (mapRef.current) {
        mapRef.current.off('moveend', handleMoveEnd)
        mapRef.current.off('zoomend', handleZoomEnd)
        mapRef.current.remove()
        mapRef.current = null
        mapInitializedRef.current = false
      }
    }
  }, [leafletLoadedRef.current])

  const clearDrawing = useCallback(() => {
    if (!mapRef.current) return
    const map = mapRef.current
    drawingMarkersRef.current.forEach(m => map.removeLayer(m))
    drawingMarkersRef.current = []
    if (drawingLineRef.current) {
      map.removeLayer(drawingLineRef.current)
      drawingLineRef.current = null
    }
    drawingPointsRef.current = []
    setDrawingPointsCount(0)
  }, [])

  const completePolygon = useCallback(() => {
    if (drawingPointsRef.current.length >= 3) {
      onPolygonComplete([...drawingPointsRef.current])
    }
    clearDrawing()
  }, [onPolygonComplete, clearDrawing])

  const undoLastPoint = useCallback(() => {
    if (!mapRef.current) return
    const map = mapRef.current
    const lastMarker = drawingMarkersRef.current.pop()
    if (lastMarker) {
      map.removeLayer(lastMarker)
    }
    drawingPointsRef.current.pop()
    if (drawingLineRef.current) {
      map.removeLayer(drawingLineRef.current)
      drawingLineRef.current = null
    }
    if (drawingPointsRef.current.length > 1) {
      const L = window.L
      drawingLineRef.current = L.polyline(
        drawingPointsRef.current.map(p => [p.lat, p.lng]),
        { color: '#3b82f6', weight: 2, opacity: 0.8, dashArray: '5, 5' }
      ).addTo(map)
    }
    setDrawingPointsCount(drawingPointsRef.current.length)
  }, [setDrawingPointsCount])

  // Handle drawing mode
  useEffect(() => {
    if (!mapRef.current || !window.L) return
    const L = window.L
    const map = mapRef.current

    const handleMapClick = (e: any) => {
      if (!isDrawingMode) return

      const { lat, lng } = e.latlng
      const newPoint = { lat, lng }

      drawingPointsRef.current.push(newPoint)

      const marker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: 'drawing-point',
          html: `<div style="background: #3b82f6; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6]
        })
      }).addTo(map)
      drawingMarkersRef.current.push(marker)

      if (drawingPointsRef.current.length > 1) {
        if (drawingLineRef.current) map.removeLayer(drawingLineRef.current)
        drawingLineRef.current = L.polyline(
          drawingPointsRef.current.map(p => [p.lat, p.lng]),
          { color: '#3b82f6', weight: 2, opacity: 0.8, dashArray: '5, 5' }
        ).addTo(map)
      }

      if (drawingPointsRef.current.length >= 3) {
        const first = drawingPointsRef.current[0]
        const d = map.distance([lat, lng], [first.lat, first.lng])
        if (d < 50) completePolygon()
      }
      setDrawingPointsCount(drawingPointsRef.current.length)
    }

    const handleKeyPress = (e: KeyboardEvent) => {
      if (!isDrawingMode) return
      if (e.key === 'Enter' && drawingPointsRef.current.length >= 3) {
        completePolygon()
      } else if (e.key === 'Escape') {
        clearDrawing()
      }
    }

    if (isDrawingMode) {
      map.on('click', handleMapClick)
      document.addEventListener('keydown', handleKeyPress)
      map.getContainer().style.cursor = 'crosshair'
    } else {
      map.off('click', handleMapClick)
      document.removeEventListener('keydown', handleKeyPress)
      map.getContainer().style.cursor = ''
      clearDrawing()
    }

    return () => {
      map.off('click', handleMapClick)
      document.removeEventListener('keydown', handleKeyPress)
      clearDrawing()
    }
  }, [isDrawingMode, completePolygon, clearDrawing])

  // Render polygons with API-driven values
  useEffect(() => {
    if (!mapRef.current || !window.L) return

    const L = window.L
    const map = mapRef.current

    // Clear old
    polygonLayersRef.current.forEach(layer => map.removeLayer(layer))
    polygonLayersRef.current.clear()

    drawnPolygons.forEach(polygon => {
      if (!polygon.isVisible) return
      const latlngs = polygon.points.map(p => [p.lat, p.lng] as [number, number])

      const value = polygonValues[polygon.id] ?? null
      let color = polygon.color

      if (value !== null) {
        // Apply first matching rule
        for (const rule of colorRules) {
          let matches = false
          switch (rule.operator) {
            case '<': matches = value < rule.value; break
            case '<=': matches = value <= rule.value; break
            case '=': matches = Math.abs(value - rule.value) < 0.1; break
            case '>=': matches = value >= rule.value; break
            case '>': matches = value > rule.value; break
          }
          if (matches) { color = rule.color; break }
        }
      }

      const layer = L.polygon(latlngs, {
        color,
        fillColor: color,
        fillOpacity: selectedPolygon === polygon.id ? 0.4 : 0.2,
        weight: selectedPolygon === polygon.id ? 3 : 2,
        opacity: 0.9
      }).addTo(map)

      layer.on('click', (e: any) => {
        L.DomEvent.stopPropagation(e)
        onPolygonSelect(selectedPolygon === polygon.id ? null : polygon.id)
      })

      layer.bindTooltip(
        `<div>
          <strong>${polygon.name}</strong><br/>
          Points: ${polygon.points.length}<br/>
          Field: ${polygon.field}<br/>
          ${value === null ? 'Loading...' : `Avg Temp: ${value.toFixed(1)}°C`}
        </div>`,
        { sticky: true, opacity: 0.95 }
      )

      polygonLayersRef.current.set(polygon.id, layer)
    })
  }, [drawnPolygons, selectedPolygon, colorRules, polygonValues])

  // Update map view only if significantly changed
  useEffect(() => {
    if (mapRef.current && window.L && mapInitializedRef.current) {
      const map = mapRef.current
      const c = map.getCenter()
      const z = map.getZoom()
      const centerChanged = Math.abs(c.lat - center[0]) > 0.001 || Math.abs(c.lng - center[1]) > 0.001
      const zoomChanged = Math.abs(z - zoom) > 0.1
      if (centerChanged || zoomChanged) map.setView(center, zoom)
    }
  }, [center[0], center[1], zoom])

  return (
    <div className="relative w-full h-full z-0">
      <div
        ref={mapContainerRef}
        className="w-full h-full rounded-2xl overflow-hidden"
        style={{ minHeight: '400px' }}
      />

      {/* Loading overlay */}
      {!leafletLoadedRef.current && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-blue-50 to-green-50 rounded-2xl z-[10]">
          <div className="text-center space-y-2">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <div className="text-sm text-muted-foreground">Loading map...</div>
          </div>
        </div>
      )}

      {/* Drawing toolbar */}
      {leafletLoadedRef.current && isDrawingMode && (
        <div className="absolute top-3 left-3 z-20 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/60 border rounded-xl shadow px-3 py-2 flex items-center gap-2">
          <span className="text-xs text-muted-foreground hidden sm:inline">
            Click to add points. Enter to finish. Esc to cancel.
          </span>
          <span className="text-xs px-2 py-1 rounded bg-muted text-foreground">
            Points: {drawingPointsRef.current.length}
          </span>
          <button
            type="button"
            onClick={undoLastPoint}
            className="text-xs px-2 py-1 rounded bg-secondary hover:opacity-90"
            disabled={drawingPointsRef.current.length === 0}
          >
            Undo
          </button>
          <button
            type="button"
            onClick={completePolygon}
            className="text-xs px-2 py-1 rounded bg-primary text-primary-foreground hover:opacity-90"
            disabled={drawingPointsRef.current.length < 3}
          >
            Finish
          </button>
        </div>
      )}
    </div>
  )
})

MapComponent.displayName = 'MapComponent'

export default MapComponent
