/**
 * App settings that administrators can change on /admin/settings.
 *
 * Stored as key/value rows in AppSetting. A missing row means "use the
 * default", so a fresh database works without any setup.
 */

import { cache } from "react";
import { db } from "@/prisma/db";

export const SETTINGS = {
  /**
   * The Faculty Portal (faculty log in to see their own office, report
   * corrections, activate accounts with a code). OFF by default: the
   * client has not decided yet whether faculty will get accounts.
   */
  facultyPortalEnabled: { default: false },
} as const;

type SettingKey = keyof typeof SETTINGS;

async function readFlag(key: SettingKey): Promise<boolean> {
  const row = await db.orm.public.AppSetting.where({ key }).first();
  return row ? row.value === "true" : SETTINGS[key].default;
}

/** Is the Faculty Portal turned on? Cached for one request. */
export const isFacultyPortalEnabled = cache(() => readFlag("facultyPortalEnabled"));

export async function setFlag(key: SettingKey, enabled: boolean) {
  const value = enabled ? "true" : "false";
  const existing = await db.orm.public.AppSetting.where({ key }).first();
  if (existing) {
    await db.orm.public.AppSetting.where({ key }).update({ value });
  } else {
    await db.orm.public.AppSetting.create({ key, value });
  }
}
