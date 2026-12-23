import { z } from "zod";
import { optionalHttpsUrlSchema, socialLinksSchema } from "./urls";

export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "moderator",
  "moderators",
  "support",
  "root",
  "system",
  "indie",
  "indiesociety",
  "indie_society",
  "official",
  "staff",
  "films",
  "filmmakers",
  "members",
  "dashboard",
  "login",
  "signup",
  "settings",
  "api",
  "about",
  "contact",
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(30, "Username must be 30 characters or fewer")
  .regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers and underscores only")
  .refine((value) => !RESERVED_USERNAMES.has(value), "That username is reserved");

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters")
  .max(80, "Display name must be 80 characters or fewer");

export const bioSchema = z.string().trim().max(600, "Bio must be 600 characters or fewer");

export const locationSchema = z.string().trim().max(100, "Location must be 100 characters or fewer");

export const profileSettingsSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  bio: bioSchema,
  location: locationSchema,
  websiteUrl: optionalHttpsUrlSchema(),
  socialLinks: socialLinksSchema,
  emailNotifications: z.boolean(),
});
export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;

export const avatarUpdateSchema = z.object({
  avatarPath: z
    .string()
    .trim()
    .regex(/^[0-9a-f-]{36}\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i, "Invalid avatar path"),
});
export type AvatarUpdateInput = z.infer<typeof avatarUpdateSchema>;

export const filmmakerProfileSchema = z.object({
  professionalName: z
    .string()
    .trim()
    .min(1, "Enter your professional or studio name")
    .max(100, "Professional name must be 100 characters or fewer"),
  biography: z
    .string()
    .trim()
    .min(20, "Tell audiences about your work (at least 20 characters)")
    .max(1500, "Biography must be 1500 characters or fewer"),
  publicLocation: locationSchema,
  websiteUrl: optionalHttpsUrlSchema(),
});
export type FilmmakerProfileInput = z.infer<typeof filmmakerProfileSchema>;
