import axios from 'axios';
import ApplicationConfig from '../applicationConfig';
import { COUNTRY } from '../services/constants';
import { getUkCountryName, isUkCountry, resetUkCountryNameCache } from './ukCountryValidation';

jest.mock('axios');
jest.mock('../applicationConfig');

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedApplicationConfig = ApplicationConfig as jest.Mocked<typeof ApplicationConfig>;
const UK_COUNTRY_NAME = 'United Kingdom of Great Britain and Northern Ireland (the)';

describe('ukCountryValidation helper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetUkCountryNameCache();
    mockedApplicationConfig.getReferenceServiceUrl.mockReturnValue('http://reference-service');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should return UK officialCountryName when GB entry is returned', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    const result = await getUkCountryName();

    expect(result).toBe(UK_COUNTRY_NAME);
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'http://reference-service/v1/countries?isoCodeAlpha2=GB',
      { timeout: 5000 }
    );
  });

  it('should select GB entry from full country list response', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [
        { officialCountryName: 'France', isoCodeAlpha2: 'FR' },
        { officialCountryName: UK_COUNTRY_NAME, isoCodeAlpha2: 'GB' },
        { officialCountryName: 'Spain', isoCodeAlpha2: 'ES' }
      ]
    });

    const result = await getUkCountryName();

    expect(result).toBe(UK_COUNTRY_NAME);
  });

  it('should return undefined when response is empty', async () => {
    mockedAxios.get.mockResolvedValue({ data: [] });

    const result = await getUkCountryName();

    expect(result).toBeUndefined();
  });

  it('should return undefined when reference service call fails', async () => {
    mockedAxios.get.mockRejectedValue(new Error('reference service unavailable'));

    const result = await getUkCountryName();

    expect(result).toBeUndefined();
  });

  it('should return false for blank saved country without calling reference service', async () => {
    const result = await isUkCountry('   ');

    expect(result).toBe(false);
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it.each([
    ...COUNTRY,
    `  ${COUNTRY[COUNTRY.length - 1].toLowerCase()}  `
  ])('should return true for COUNTRY list value and skip lookup: %s', async (savedCountry) => {
    const result = await isUkCountry(savedCountry);

    expect(result).toBe(true);
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it('should use lookup path when country is not in COUNTRY list and match fetched UK official country name', async () => {
    const fetchedUkCountryName = 'The United Kingdom of Great Britain and Northern Ireland';

    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: fetchedUkCountryName,
        isoCodeAlpha2: 'GB'
      }]
    });

    const result = await isUkCountry(`  ${fetchedUkCountryName}  `);

    expect(result).toBe(true);
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it('should return false when saved country does not match UK official country name via lookup path', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    const result = await isUkCountry('Ireland');

    expect(result).toBe(false);
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it('should return false when lookup fails for non-matching COUNTRY value', async () => {
    mockedAxios.get.mockRejectedValue(new Error('reference service unavailable'));

    const result = await isUkCountry('Ireland');

    expect(result).toBe(false);
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it('should cache successful UK country lookup and avoid repeated HTTP calls', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    const first = await getUkCountryName();
    const second = await getUkCountryName();

    expect(first).toBe(UK_COUNTRY_NAME);
    expect(second).toBe(UK_COUNTRY_NAME);
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it('should refresh cache after TTL expiry', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    await getUkCountryName();
    jest.setSystemTime(new Date('2026-01-01T00:04:59.999Z'));
    await getUkCountryName();
    jest.setSystemTime(new Date('2026-01-01T00:05:00.001Z'));
    await getUkCountryName();

    expect(mockedAxios.get).toHaveBeenCalledTimes(2);
  });

  it('should coalesce concurrent lookup calls into a single HTTP request', async () => {
    let resolveLookup: ((value: { data: Array<{ officialCountryName: string; isoCodeAlpha2: string }> }) => void) | undefined;

    mockedAxios.get.mockImplementation(() => new Promise((resolve) => {
      resolveLookup = resolve;
    }));

    const firstCall = getUkCountryName();
    const secondCall = getUkCountryName();

    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    expect(resolveLookup).toBeDefined();

    resolveLookup?.({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    const [firstResult, secondResult] = await Promise.all([firstCall, secondCall]);

    expect(firstResult).toBe(UK_COUNTRY_NAME);
    expect(secondResult).toBe(UK_COUNTRY_NAME);
  });

  it('should not cache failed lookups across repeated calls', async () => {
    mockedAxios.get.mockRejectedValue(new Error('reference service unavailable'));

    const firstResult = await getUkCountryName();
    const secondResult = await getUkCountryName();

    expect(firstResult).toBeUndefined();
    expect(secondResult).toBeUndefined();
    expect(mockedAxios.get).toHaveBeenCalledTimes(2);
  });

  it('should pass timeout option to axios.get', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    await getUkCountryName();

    expect(mockedAxios.get).toHaveBeenCalledWith(
      'http://reference-service/v1/countries?isoCodeAlpha2=GB',
      { timeout: 5000 }
    );
  });

  it('should clear cache when reset is called', async () => {
    mockedAxios.get.mockResolvedValue({
      data: [{
        officialCountryName: UK_COUNTRY_NAME,
        isoCodeAlpha2: 'GB'
      }]
    });

    await getUkCountryName();
    resetUkCountryNameCache();
    await getUkCountryName();

    expect(mockedAxios.get).toHaveBeenCalledTimes(2);
  });
});
