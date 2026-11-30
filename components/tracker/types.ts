export type MaintenanceItem = {
  id: string
  maintenanceRecordId: string
  remarkId: string | null
  remark: string
  priceUsd: string
  priceKhr: string
}

export type MaintenanceRecord = {
  id: string
  serviceDate: string
  odometerKm: number | null
  trackOdometer: boolean
  items: MaintenanceItem[]
}

export type MaintenanceVehicle = {
  id: string
  name: string
  plateNumber: string | null
  notes: string | null
  lastOdometerKm: number | null
  odometerLimitKm: number | null
  oilAgeLimitMonths: number | null
}

export type RemarkOption = { id: string; name: string }

export type DashboardSection = 'overview' | 'garage' | 'timeline' | 'remarks'
