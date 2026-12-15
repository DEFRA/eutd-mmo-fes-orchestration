import * as jsonfile from "jsonfile";

import CommodityService from "./commodity.service";

describe("CatchService.searchCC", () => {
  it("should return an array of commodity codes", async () => {
    const result = await CommodityService.searchCC();
    expect(Array.isArray(result)).toBeTruthy();
  });

  it("should thrown an error if commodity codes cannot be read", async () => {
    const mockJsonFile = jest.spyOn(jsonfile, "readFile").mockImplementation((_filePath, options) => {
      const callback = options as unknown as jsonfile.ReadCallback;
      callback(new Error("a"), undefined);
      return Promise.resolve();
    });
    let error;
    try {
      await CommodityService.searchCC();
    } catch (e) {
      error = e;
    }
    mockJsonFile.mockRestore();
    expect(error).toBeTruthy();
    expect(error.message).toBe("Cannot readAll commodity codes");
  });
});
