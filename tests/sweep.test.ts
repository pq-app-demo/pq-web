import { describe, expect, it } from "vitest"
import { generateMlDsa65, importMlDsa65 } from "../src/lib/mldsa.ts"
import { backupJson, parseBackup, sweepStatus } from "../src/lib/sweep.ts"

describe("automatic transfer status", () => {
  it("follows the allowance", () => {
    expect(sweepStatus(0n, 0n)).toBe("off")
    expect(sweepStatus(0n, 5n)).toBe("off")
    expect(sweepStatus(4n, 5n)).toBe("low")
    expect(sweepStatus(5n, 5n)).toBe("on")
    expect(sweepStatus(1n, 0n)).toBe("on")
  })
})

describe("key backup", () => {
  it("restores the same usable key", async () => {
    const key = await generateMlDsa65()
    const restored = parseBackup(backupJson("0x1111111111111111111111111111111111111111", key))
    await expect(importMlDsa65(restored.publicKey, restored.secretKey)).resolves.toEqual(key)
  })

  it("rejects other files", () => {
    for (const text of ["", "null", "[]", "{\"publicKey\":\"0x\"}"]) expect(() => parseBackup(text)).toThrow("not a key backup")
  })
})
