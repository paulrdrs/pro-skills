import type { UserConfig } from "@commitlint/types"

const config: UserConfig = {
  // Temporary local fixups must be folded before the PR can land.
  defaultIgnores: process.env.CI !== "true",
  extends: ["@commitlint/config-conventional"],
  rules: {
    "body-empty": [2, "always"],
    "header-max-length": [2, "always", 80],
    "footer-empty": [2, "always"]
  }
}

export default config
