import axios from 'axios';
import ApplicationConfig from '../applicationConfig';
import logger from '../logger';
import { ICountry } from '../persistence/schema/common';
import { COUNTRY } from '../services/constants';

const UK_ISO_CODE_ALPHA2 = 'GB';
const UK_COUNTRY_NAME_CACHE_TTL_MS = 5 * 60 * 1000;
const UK_COUNTRY_LOOKUP_TIMEOUT_MS = 5000;
const UK_COUNTRY_VALUES = new Set(COUNTRY.map((country) => country.trim().toUpperCase()));

let cachedUkCountryName: string | undefined;
let ukCountryNameCacheExpiryTimestamp = 0;
let ukCountryNameLookupPromise: Promise<string | undefined> | undefined;

const sanitizeLookupError = (error: unknown): { code: string; message: string } => {
  const defaultCode = 'UNKNOWN';
  const defaultMessage = 'Unknown error';

  if (typeof error === 'string' && error.trim()) {
    return { code: defaultCode, message: error };
  }

  if (typeof error === 'object' && error !== null) {
    const errorWithCode = error as { code?: unknown; message?: unknown };
    const code = typeof errorWithCode.code === 'string' && errorWithCode.code.trim()
      ? errorWithCode.code
      : defaultCode;
    const message = typeof errorWithCode.message === 'string' && errorWithCode.message.trim()
      ? errorWithCode.message
      : defaultMessage;

    return { code, message };
  }

  return { code: defaultCode, message: defaultMessage };
};

export const resetUkCountryNameCache = (): void => {
  cachedUkCountryName = undefined;
  ukCountryNameCacheExpiryTimestamp = 0;
  ukCountryNameLookupPromise = undefined;
};

const getCachedUkCountryName = (): string | undefined => {
  if (!cachedUkCountryName) {
    return undefined;
  }

  if (Date.now() >= ukCountryNameCacheExpiryTimestamp) {
    resetUkCountryNameCache();
    return undefined;
  }

  return cachedUkCountryName;
};

export const getUkCountryName = async (): Promise<string | undefined> => {
  const cachedName = getCachedUkCountryName();
  if (cachedName) {
    return cachedName;
  }

  if (ukCountryNameLookupPromise !== undefined) {
    return ukCountryNameLookupPromise;
  }

  ukCountryNameLookupPromise = (async (): Promise<string | undefined> => {
    try {
      const referenceServiceUrl = ApplicationConfig.getReferenceServiceUrl();
      const { data: countries } = await axios.get<ICountry[]>(
        `${referenceServiceUrl}/v1/countries?isoCodeAlpha2=${UK_ISO_CODE_ALPHA2}`,
        { timeout: UK_COUNTRY_LOOKUP_TIMEOUT_MS },
      );
      const countryList = Array.isArray(countries) ? countries : [];

      const ukCountry = countryList.find((country: ICountry) =>
        country?.isoCodeAlpha2?.trim().toUpperCase() === UK_ISO_CODE_ALPHA2 &&
        country?.officialCountryName?.trim()
      );

      if (!ukCountry?.officialCountryName?.trim()) {
        logger.warn('[UK-COUNTRY][GET-NAME][NOT-FOUND]');
        return undefined;
      }

      const officialCountryName = ukCountry.officialCountryName.trim();
      cachedUkCountryName = officialCountryName;
      ukCountryNameCacheExpiryTimestamp = Date.now() + UK_COUNTRY_NAME_CACHE_TTL_MS;

      return officialCountryName;
    } catch (error) {
      const { code, message } = sanitizeLookupError(error);
      logger.error(`[UK-COUNTRY][GET-NAME][FAILED][code:${code}][message:${message}]`);
      return undefined;
    }
  })().finally(() => {
    ukCountryNameLookupPromise = undefined;
  });

  return ukCountryNameLookupPromise;
};

export const isUkCountry = async (savedCountry: string | undefined): Promise<boolean> => {
  if (!savedCountry?.trim()) {
    return false;
  }

  const normalisedSavedCountry = savedCountry.trim();
  if (UK_COUNTRY_VALUES.has(normalisedSavedCountry.toUpperCase())) {
    return true;
  }

  const ukCountryName = await getUkCountryName();

  if (!ukCountryName) {
    return false;
  }

  return normalisedSavedCountry === ukCountryName.trim();
};
