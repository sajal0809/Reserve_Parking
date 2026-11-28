/** Shapes shared between server and client. */

export type VehicleType = "car" | "bike";
export type BookingStatus = "pending_payment" | "confirmed" | "arrived" | "completed" | "cancelled" | "no_show" | "expired";

export type Mall = {
  id: string;
  slug: string;
  name: string;
  area: string;
  city: string;
  address: string;
  mapsQuery: string;
  arrivalNote: string;
  sectionLabel: string;
  lat: number | null;
  lng: number | null;
  timezone: string;
  openMinute: number;
  closeMinute: number;
  ratePaisePerHour: number;
  maxHours: number;
  active: boolean;
};

export type Spot = {
  id: string;
  mallId: string;
  code: string;
  rowLabel: string;
  rowName: string;
  position: number;
  vehicleType: VehicleType;
  blocked: boolean;
  blockedReason: string | null;
};

export type SpotAvailability = Spot & {
  state: "free" | "taken" | "blocked" | "mine";
  /** When the bay is taken during the chosen window: the bookings that overlap it. */
  busy: { startAt: string; endAt: string }[];
};

export type PendingPayment = {
  id: string;
  kind: "booking" | "extension";
  hours: number;
  amountPaise: number;
  expiresAt: string;
  provider: "razorpay" | "mock";
  orderId: string | null;
};

export type Booking = {
  id: string;
  code: string;
  passToken?: string;
  mall: Pick<Mall, "slug" | "name" | "area" | "city" | "address" | "mapsQuery" | "arrivalNote" | "sectionLabel" | "timezone" | "ratePaisePerHour" | "closeMinute">;
  spot: { id: string; code: string; rowName: string; vehicleType: VehicleType };
  name: string;
  phone: string;
  vehicleNumber: string;
  vehicleType: VehicleType;
  startAt: string;
  endAt: string;
  arriveBy: string;
  hours: number;
  amountPaidPaise: number;
  status: BookingStatus;
  holdExpiresAt: string | null;
  arrivedAt: string | null;
  vacatedAt: string | null;
  issueStatus: "open" | "resolved" | null;
  issueNote: string | null;
  issueResolution: string | null;
  pendingPayment: PendingPayment | null;
  refunds: { amountPaise: number; status: "refund_due" | "refunded" }[];
  createdAt: string;
};

export type BoardSpot = Spot & {
  state: "free" | "blocked" | "held" | "upcoming" | "arriving" | "occupied" | "overstay";
  current: Booking | null; // booking the state refers to
  next: { code: string; startAt: string } | null;
};

export type OperatorBoard = {
  mall: Mall;
  now: string;
  spots: BoardSpot[];
  today: Booking[];
  issues: Booking[];
  events: { id: number; action: string; detail: string | null; actor: string; createdAt: string; spotCode: string | null }[];
  stats: { free: number; occupied: number; reserved: number; blocked: number; revenueTodayPaise: number; noShowsToday: number };
};
