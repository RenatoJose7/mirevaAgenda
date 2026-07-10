import { AgendaView } from "@/components/agenda-view";
import { requireBusiness } from "@/lib/auth/server";
import {
  getAttendanceLocationsForBusiness,
  getBookingSettingsForBusiness,
  getBreaksForBusiness,
  getAppointmentsForBusiness,
  getFutureScheduleBlocksForBusiness,
  getCustomerAttendanceControlsForBusiness,
  getProfessionalsForBusiness,
  getProfessionalServicesForBusiness,
  getServicesForBusiness,
  getUnreadNotificationCountForBusiness,
  getWorkingHoursForBusiness,
} from "@/lib/business/server";

export const dynamic = "force-dynamic";

export default async function AgendaPage() {
  const business = await requireBusiness();
  const today = new Date().toISOString().slice(0, 10);
  const [professionals, services, links, workingHours, breaks, settings, attendanceLocations, blocks, appointments, attendanceControls, unreadCount] = await Promise.all([
    getProfessionalsForBusiness(business.id),
    getServicesForBusiness(business.id),
    getProfessionalServicesForBusiness(business.id),
    getWorkingHoursForBusiness(business.id),
    getBreaksForBusiness(business.id),
    getBookingSettingsForBusiness(business.id),
    getAttendanceLocationsForBusiness(business.id),
    getFutureScheduleBlocksForBusiness(business.id),
    getAppointmentsForBusiness(business.id, { from: today, limit: 200 }),
    getCustomerAttendanceControlsForBusiness(business.id),
    getUnreadNotificationCountForBusiness(business.id),
  ]);

  return (
    <AgendaView
      businessId={business.id}
      businessName={business.name}
      businessSlug={business.slug}
      themeKey={business.theme_key}
      bookingConfirmationMode={business.booking_confirmation_mode}
      initialProfessionals={professionals}
      initialServices={services}
      initialLinks={links}
      initialWorkingHours={workingHours}
      initialBreaks={breaks}
      initialSettings={settings}
      initialAttendanceLocations={attendanceLocations}
      initialBlocks={blocks}
      initialAppointments={appointments}
      initialAttendanceControls={attendanceControls}
      unreadCount={unreadCount}
    />
  );
}
