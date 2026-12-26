/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional FBX body with SMPL joint names, relative to `public/`. */
  readonly VITE_BODY_MODEL?: string;
}
