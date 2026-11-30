/**
 * Data the proposal form needs to fill a row in automatically:
 * every faculty member and every office, already written the way the
 * spreadsheet shows them.
 */

import { db } from "@/prisma/db";
import { departmentCode } from "@/lib/departments";
import { officeLabel, officeTypeText, sheetName, tenureText, titleText } from "@/lib/proposals";
import { STATUS_LABELS } from "@/lib/labels";

export type FacultyOption = {
  id: number;
  label: string;
  occupantName: string;
  department: string;
  title: string;
  tenureTrack: string;
  hasOffice: boolean;
};

export type OfficeOption = {
  id: number;
  label: string;
  building: string;
  officeType: string;
  status: string;
  capacity: number;
  occupants: { facultyId: number; firstName: string; lastName: string }[];
};

export async function loadFormOptions() {
  const [faculty, offices, allocations, departments] = await Promise.all([
    db.orm.public.Faculty.orderBy((f) => f.lastName.asc()).all(),
    db.orm.public.Office.all(),
    db.orm.public.Allocation.where({ endedAt: null }).all(),
    db.orm.public.Department.all(),
  ]);

  const facultyOptions: FacultyOption[] = faculty.map((f) => {
    const department = departments.find((d) => d.id === f.departmentId);
    return {
      id: f.id,
      label: `${f.lastName}, ${f.firstName}`,
      occupantName: sheetName(f),
      department: departmentCode(department?.name),
      title: titleText(f.facultyRank),
      tenureTrack: tenureText(f.tenureStatus),
      hasOffice: allocations.some((a) => a.facultyId === f.id),
    };
  });

  const officeOptions: OfficeOption[] = offices
    .map((o) => ({
      id: o.id,
      label: officeLabel(o),
      building: o.building,
      officeType: officeTypeText(o),
      status: STATUS_LABELS[o.status] ?? o.status,
      capacity: o.capacity,
      occupants: allocations
        .filter((a) => a.officeId === o.id)
        .map((a) => faculty.find((f) => f.id === a.facultyId))
        .filter((f) => f !== undefined)
        .map((f) => ({ facultyId: f.id, firstName: f.firstName, lastName: f.lastName })),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  return { facultyOptions, officeOptions, departments };
}
