"use client"

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { MapPin, Pencil, RotateCcw, Plus, Trash2, Database, Palette, Menu, Eye, Settings, Calendar, Clock, Play, Pause, StepBack, StepForward, Repeat } from 'lucide-react'
import { fetchTemperatureAverage, computeCentroid } from './lib/open-meteo'

// Dynamically import map component to avoid SSR issues
const MapComponent = dynamic(() => import('./components/interactive-map'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-gradient-to-br from-blue-50 to-green-50 flex items-center justify-center rounded-2xl">
      <div className="text-center space-y-2">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        <div className="text-sm text-muted-foreground">Loading map...</div>
      </div>
    </div>
  )
})

// Types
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

// Helpers
const hourMs = 60 * 60 * 1000
const formatDateTime = (timestamp: number) => {
  const date = new Date(timestamp)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  })
}
const getTimeRangeText = (range: number[], isDualHandle: boolean) => {
  if (isDualHandle) return `${formatDateTime(range[0])} to ${formatDateTime(range[1])}`
  return formatDateTime(range[0])
}
const colorOptions = [
  { value: '#ef4444', label: 'Red' },
  { value: '#3b82f6', label: 'Blue' },
  { value: '#22c55e', label: 'Green' },
  { value: '#f59e0b', label: 'Orange' },
  { value: '#8b5cf6', label: 'Purple' },
  { value: '#06b6d4', label: 'Cyan' },
  { value: '#f97316', label: 'Orange' },
  { value: '#84cc16', label: 'Lime' }
]

// Timeline autoplay speeds (hours per tick)
const speedOptions = [
  { label: '0.5x', hoursPerTick: 0.5 },
  { label: '1x', hoursPerTick: 1 },
  { label: '2x', hoursPerTick: 2 },
  { label: '4x', hoursPerTick: 4 },
]

// Range window options (for dual handle mode)
const rangeWindowHours = [6, 12, 24, 48]

export default function SpatialDashboard() {
  // Timeline state
  const [isDualHandle, setIsDualHandle] = useState(false)
  const [timeRange, setTimeRange] = useState([Date.now()])
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState(speedOptions[1].hoursPerTick) // 1x
  const [loop, setLoop] = useState(true)
  const [windowHours, setWindowHours] = useState<number>(24)

  // Map state
  const [isDrawingMode, setIsDrawingMode] = useState(false)
  const [drawnPolygons, setDrawnPolygons] = useState<DrawnPolygon[]>([])
  const [selectedPolygon, setSelectedPolygon] = useState<string | null>(null)
  const [mapCenter, setMapCenter] = useState<[number, number]>([40.7128, -74.0060]) // NYC default
  const [mapZoom, setMapZoom] = useState(10)
  const mapRef = useRef<any>(null)

  // Data controls state
  const [dataSource, setDataSource] = useState('open-meteo')
  const [selectedField, setSelectedField] = useState('temperature_2m')
  const [colorRules, setColorRules] = useState<ColorRule[]>([
    { id: '1', operator: '<', value: 10, color: '#ef4444', label: 'Cold' },
    { id: '2', operator: '>=', value: 10, color: '#3b82f6', label: 'Moderate' },
    { id: '3', operator: '>=', value: 25, color: '#22c55e', label: 'Warm' }
  ])

  // Mobile sidebar state
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)

  // Polygon values from API
  const [polygonValues, setPolygonValues] = useState<Record<string, number | null>>({})

  // 30-day window (±15 days)
  const now = Date.now()
  const timelineStart = now - 15 * 24 * hourMs
  const timelineEnd = now + 15 * 24 * hourMs

  // Ensure dual handle window size
  useEffect(() => {
    if (isDualHandle) {
      const current = timeRange[0] || now
      setTimeRange([current, current + windowHours * hourMs])
    } else {
      setTimeRange([timeRange[0] || now])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDualHandle, windowHours])

  const handleTimelineChange = (values: number[]) => {
    setTimeRange(values)
  }

  const toggleTimelineMode = () => {
    setIsDualHandle(prev => !prev)
  }

  // Autoplay loop
  useEffect(() => {
    if (!isPlaying) return
    const tickMs = 700 // interval between updates
    const interval = setInterval(() => {
      setTimeRange(prev => {
        if (!prev.length) return [now]
        const step = speed * hourMs
        if (isDualHandle) {
          const width = (prev[1] ?? prev[0]) - prev[0]
          let newStart = prev[0] + step
          let newEnd = newStart + width
          if (newEnd > timelineEnd) {
            if (loop) {
              newStart = timelineStart
              newEnd = newStart + width
            } else {
              setIsPlaying(false)
              return prev
            }
          }
          return [newStart, newEnd]
        } else {
          let newT = prev[0] + step
          if (newT > timelineEnd) {
            if (loop) newT = timelineStart
            else {
              setIsPlaying(false)
              return prev
            }
          }
          return [newT]
        }
      })
    }, tickMs)
    return () => clearInterval(interval)
  }, [isPlaying, speed, isDualHandle, loop, timelineStart, timelineEnd, now])

  // API: fetch average temperature for each polygon on changes
  useEffect(() => {
    let cancelled = false
    const fetchAll = async () => {
      if (dataSource !== 'open-meteo' || selectedField !== 'temperature_2m') return

      const start = isDualHandle ? timeRange[0] : timeRange[0]
      const end = isDualHandle ? timeRange[1] : timeRange[0] + hourMs // single hour

      const visible = drawnPolygons.filter(p => p.isVisible && p.points.length >= 3)
      const entries = await Promise.all(
        visible.map(async (p) => {
          const c = computeCentroid(p.points)
          const { average } = await fetchTemperatureAverage(c.lat, c.lng, start, end)
          return [p.id, average] as const
        })
      )

      if (!cancelled) {
        const next: Record<string, number | null> = {}
        for (const [id, avg] of entries) next[id] = avg
        setPolygonValues(next)
      }
    }
    // Debounce a bit to avoid hammering the API during scrubbing
    const t = setTimeout(() => {
      fetchAll().catch(console.error)
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [timeRange, isDualHandle, drawnPolygons, dataSource, selectedField])

  // Polygon handlers
  const handleDrawPolygon = () => setIsDrawingMode(v => !v)
  const handleResetMap = () => {
    setIsDrawingMode(false)
    setSelectedPolygon(null)
    setMapCenter([40.7128, -74.0060])
    setMapZoom(10)
  }

  const handlePolygonComplete = useCallback((points: Array<{ lat: number; lng: number }>) => {
    if (points.length >= 3) {
      const newPolygon: DrawnPolygon = {
        id: Date.now().toString(),
        name: `Polygon ${drawnPolygons.length + 1}`,
        points,
        color: colorOptions[drawnPolygons.length % colorOptions.length].value,
        dataSource,
        field: selectedField,
        rules: [...colorRules],
        createdAt: Date.now(),
        isVisible: true
      }
      setDrawnPolygons(prev => [...prev, newPolygon])
      setIsDrawingMode(false)
      setSelectedPolygon(newPolygon.id)
    }
  }, [drawnPolygons.length, dataSource, selectedField, colorRules])

  const togglePolygonVisibility = (id: string) => {
    setDrawnPolygons(polygons =>
      polygons.map(p => p.id === id ? { ...p, isVisible: !p.isVisible } : p)
    )
  }
  const renamePolygon = (id: string, newName: string) => {
    setDrawnPolygons(polygons => polygons.map(p => p.id === id ? { ...p, name: newName } : p))
  }
  const deletePolygon = (id: string) => {
    setDrawnPolygons(polygons => polygons.filter(p => p.id !== id))
    if (selectedPolygon === id) setSelectedPolygon(null)
  }
  const addColorRule = () => {
    const newRule: ColorRule = { id: Date.now().toString(), operator: '>=', value: 0, color: '#6b7280', label: 'New Rule' }
    setColorRules([...colorRules, newRule])
  }
  const updateColorRule = (id: string, updates: Partial<ColorRule>) => {
    setColorRules(rules => rules.map(r => r.id === id ? { ...r, ...updates } : r))
  }
  const deleteColorRule = (id: string) => setColorRules(rules => rules.filter(r => r.id !== id))

  // Sidebar content
  const SidebarContentEl = useMemo(() => (
    <div className="space-y-6">
      <Card className="shadow-sm rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Database className="h-4 w-4" />
            Data Source
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Select value={dataSource} onValueChange={setDataSource}>
            <SelectTrigger>
              <SelectValue placeholder="Select data source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="open-meteo">Open-Meteo</SelectItem>
            </SelectContent>
          </Select>
          <Select value={selectedField} onValueChange={setSelectedField}>
            <SelectTrigger>
              <SelectValue placeholder="Select field" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="temperature_2m">Temperature (2m)</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card className="shadow-sm rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Palette className="h-4 w-4" />
            Color Rules
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {colorRules.map((rule) => (
            <div key={rule.id} className="flex items-center gap-2 p-2 border rounded-xl">
              <Select value={rule.operator} onValueChange={(v) => updateColorRule(rule.id, { operator: v })}>
                <SelectTrigger className="w-16">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="<">{'<'}</SelectItem>
                  <SelectItem value="<=">{'\u2264'}</SelectItem>
                  <SelectItem value="=">=</SelectItem>
                  <SelectItem value=">=">{'\u2265'}</SelectItem>
                  <SelectItem value=">">{'>'}</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="number"
                value={rule.value}
                onChange={(e) => updateColorRule(rule.id, { value: parseFloat(e.target.value) })}
                className="w-20"
              />
              <div className="flex items-center gap-1">
                <div
                  className="w-6 h-6 rounded border cursor-pointer"
                  style={{ backgroundColor: rule.color }}
                  onClick={() => {
                    const newColor = colorOptions[Math.floor(Math.random() * colorOptions.length)].value
                    updateColorRule(rule.id, { color: newColor })
                  }}
                />
                <Input
                  value={rule.label}
                  onChange={(e) => updateColorRule(rule.id, { label: e.target.value })}
                  className="flex-1 text-xs"
                  placeholder="Label"
                />
              </div>
              <Button variant="ghost" size="sm" onClick={() => deleteColorRule(rule.id)} className="h-8 w-8 p-0">
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={addColorRule} className="w-full">
            <Plus className="h-4 w-4 mr-2" />
            Add Rule
          </Button>
        </CardContent>
      </Card>

      <Card className="shadow-sm rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Polygons ({drawnPolygons.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {drawnPolygons.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No polygons drawn yet</p>
          ) : (
            <div className="space-y-2">
              {drawnPolygons.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 border rounded-xl transition-colors ${selectedPolygon === p.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-1">
                      <div className="w-3 h-3 rounded-full border" style={{ backgroundColor: p.color }} />
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => renamePolygon(p.id, e.target.value)}
                        className="text-sm font-medium bg-transparent border-none outline-none flex-1"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => togglePolygonVisibility(p.id)}>
                              <Eye className={`h-3 w-3 ${p.isVisible ? '' : 'opacity-50'}`} />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{p.isVisible ? 'Hide' : 'Show'}</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                        onClick={(e) => { e.stopPropagation(); deletePolygon(p.id) }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {p.points.length} points • {p.field} • {p.isVisible ? 'Visible' : 'Hidden'} • {polygonValues[p.id] == null ? 'Loading…' : `Avg: ${polygonValues[p.id]?.toFixed(1)}°C`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  ), [colorRules, dataSource, selectedField, drawnPolygons, selectedPolygon, polygonValues])

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background">
        {/* Timeline Section - Sticky. Elevate z-index above Leaflet panes */}
        <div className="sticky top-0 z-[4000] bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b">
          <div className="container mx-auto px-4 py-4">
            <Card className="rounded-2xl shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-semibold flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Timeline Control
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">{isDualHandle ? 'Range Mode' : 'Single Mode'}</Badge>
                    <Button variant="outline" size="sm" onClick={toggleTimelineMode}>
                      <Clock className="h-4 w-4 mr-2" />
                      {isDualHandle ? 'Single' : 'Range'}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Player controls */}
                <div className="flex flex-col md:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="outline" onClick={() => {
                      setTimeRange(prev => {
                        if (!prev.length) return [now]
                        const step = hourMs
                        if (isDualHandle) {
                          const width = (prev[1] ?? prev[0]) - prev[0]
                          const newStart = Math.max(timelineStart, prev[0] - step)
                          return [newStart, newStart + width]
                        } else {
                          const newT = Math.max(timelineStart, prev[0] - step)
                          return [newT]
                        }
                      })
                    }}>
                      <StepBack className="h-4 w-4" />
                    </Button>
                    <Button size="icon" onClick={() => setIsPlaying(p => !p)}>
                      {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button size="icon" variant="outline" onClick={() => {
                      setTimeRange(prev => {
                        if (!prev.length) return [now]
                        const step = hourMs
                        if (isDualHandle) {
                          const width = (prev[1] ?? prev[0]) - prev[0]
                          const newStart = Math.min(timelineEnd - width, prev[0] + step)
                          return [newStart, newStart + width]
                        } else {
                          const newT = Math.min(timelineEnd, prev[0] + step)
                          return [newT]
                        }
                      })
                    }}>
                      <StepForward className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant={loop ? "default" : "outline"}
                      onClick={() => setLoop(l => !l)}
                    >
                      <Repeat className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select value={String(speed)} onValueChange={(v) => setSpeed(parseFloat(v))}>
                      <SelectTrigger className="w-[110px]">
                        <SelectValue placeholder="Speed" />
                      </SelectTrigger>
                      <SelectContent>
                        {speedOptions.map(s => (
                          <SelectItem key={s.label} value={String(s.hoursPerTick)}>{s.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isDualHandle && (
                      <Select value={String(windowHours)} onValueChange={(v) => setWindowHours(parseInt(v))}>
                        <SelectTrigger className="w-[140px]">
                          <SelectValue placeholder="Window" />
                        </SelectTrigger>
                        <SelectContent>
                          {rangeWindowHours.map(h => (
                            <SelectItem key={h} value={String(h)}>{h}h window</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                {/* Selected Time Display */}
                <div className="text-center">
                  <div className="text-sm font-medium text-muted-foreground mb-1">
                    Selected {isDualHandle ? 'Time Range' : 'Time'}
                  </div>
                  <div className="text-lg font-semibold">
                    {getTimeRangeText(timeRange, isDualHandle)}
                  </div>
                </div>

                {/* Timeline Slider */}
                <div className="px-4">
                  <Slider
                    value={timeRange}
                    onValueChange={handleTimelineChange}
                    min={timelineStart}
                    max={timelineEnd}
                    step={hourMs}
                    className="w-full"
                    {...(isDualHandle && {
                      minStepsBetweenThumbs: 1,
                      defaultValue: [timeRange[0], timeRange[1] || timeRange[0] + windowHours * hourMs]
                    })}
                  />
                  <div className="flex justify-between text-xs text-muted-foreground mt-2">
                    <span>{formatDateTime(timelineStart)}</span>
                    <span className="font-medium">Today</span>
                    <span>{formatDateTime(timelineEnd)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex">
          {/* Map Section */}
          <div className="flex-1">
            <div className="container mx-auto px-4 py-6">
              <Card className="h-[600px] relative overflow-hidden rounded-2xl shadow-md">
                <CardContent className="p-0 h-full">
                  <MapComponent
                    ref={mapRef}
                    center={mapCenter}
                    zoom={mapZoom}
                    isDrawingMode={isDrawingMode}
                    drawnPolygons={drawnPolygons}
                    selectedPolygon={selectedPolygon}
                    onPolygonComplete={handlePolygonComplete}
                    onPolygonSelect={setSelectedPolygon}
                    onMapMove={setMapCenter}
                    onMapZoom={setMapZoom}
                    colorRules={colorRules}
                    polygonValues={polygonValues}
                  />

                  {/* Map Controls */}
                  <div className="absolute top-4 left-4 space-y-2 z-[1200]">
                    <Button
                      variant={isDrawingMode ? "default" : "secondary"}
                      size="sm"
                      onClick={handleDrawPolygon}
                      className="shadow-lg rounded-xl"
                    >
                      <Pencil className="h-4 w-4 mr-2" />
                      {isDrawingMode ? 'Stop Drawing' : 'Draw Polygon'}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetMap}
                      className="shadow-lg rounded-xl"
                    >
                      <RotateCcw className="h-4 w-4 mr-2" />
                      Reset Map
                    </Button>
                  </div>

                  {/* Mobile Sidebar Toggle (ensure highest z-index above map) */}
                  <div className="absolute top-4 right-4 md:hidden z-[3500]">
                    <Sheet open={isMobileSidebarOpen} onOpenChange={setIsMobileSidebarOpen}>
                      <SheetTrigger asChild>
                        <Button variant="outline" size="sm" className="shadow-lg rounded-xl">
                          <Menu className="h-4 w-4" />
                        </Button>
                      </SheetTrigger>
                      <SheetContent side="right" className="w-80 overflow-y-auto z-[5000]">
                        <SheetHeader>
                          <SheetTitle className="flex items-center gap-2">
                            <Settings className="h-5 w-5" />
                            Controls
                          </SheetTitle>
                        </SheetHeader>
                        <div className="mt-6 pb-6">
                          {SidebarContentEl}
                        </div>
                      </SheetContent>
                    </Sheet>
                  </div>

                  {/* Drawing Mode Indicator */}
                  {isDrawingMode && (
                    <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 z-[1200]">
                      <Badge className="shadow-lg bg-primary text-primary-foreground rounded-xl px-3 py-1.5">
                        Drawing Mode Active - Click to add points (3+ points required)
                      </Badge>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Desktop Sidebar */}
          <div className="hidden md:block w-80 border-l bg-muted/30">
            <div className="p-6 h-full overflow-y-auto sticky top-[92px]">
              {/* sticky offset matches header height for nicer UX */}
              <div className="flex items-center gap-2 mb-6">
                <Settings className="h-5 w-5" />
                <h2 className="text-lg font-semibold">Controls</h2>
              </div>
              {SidebarContentEl}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t bg-muted/30">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <div className="flex items-center gap-4">
                <span>Powered by Open-Meteo</span>
                <Separator orientation="vertical" className="h-4" />
                <a href="#" className="hover:text-foreground transition-colors">GitHub</a>
                <a href="#" className="hover:text-foreground transition-colors">Docs</a>
              </div>
              <div className="text-xs">Spatial-Temporal Data Analysis Dashboard</div>
            </div>
          </div>
        </footer>
      </div>
    </TooltipProvider>
  )
}
