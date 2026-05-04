import { AdapterCapabilitySchema, AdapterModeSchema } from "@acp/contracts";

export const AdapterCapabilityValues = AdapterCapabilitySchema.options;
export const AdapterModeValues = AdapterModeSchema.options;

export type AdapterCapability = (typeof AdapterCapabilityValues)[number];
export type AdapterMode = (typeof AdapterModeValues)[number];
