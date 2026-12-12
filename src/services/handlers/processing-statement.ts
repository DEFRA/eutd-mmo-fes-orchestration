import applicationConfig from "../../applicationConfig";
import {
  MAX_COMMODITY_CODE_LENGTH,
  MAX_PERSON_RESPONSIBLE_LENGTH,
  MAX_PLANT_NAME_LENGTH,
  MIN_COMMODITY_CODE_LENGTH,
  MIN_PERSON_RESPONSIBLE_LENGTH,
} from "../../services/constants";
import { validateCompletedDocument, validateSpecies, validateCommodityCode as validateCommodityCodeOnDocument } from "../../validators/documentValidator";
import { validateCountriesName } from "../../validators/countries.validator";
import { validateSpeciesName, validateSpeciesWithSuggestions } from "../../validators/fish.validator";
import { ICountry } from "../../persistence/schema/common";
import { validateCommodityCode } from "../../validators/pssdCommodityCode.validator";
import { validateProcessingPlant } from "../../validators/processingPlant.validator";
import { SpeciesSuggestionError } from "../../validators/validationErrors";
import {
  cleanDate,
  isPositiveNumberWithTwoDecimals, numberAsString, today,
  validateDate,
  validateWhitespace,
  validateExportHealthCertificateFormat,
  validateCCNumberFormat,
  validateUKCCNumberFormat,
  isInvalidLength,
  validatePersonResponsibleForConsignmentFormat,
  validateMaximumFutureDate,
  validateNonUKCCNumberCharLimit,
  validateProductDescriptions,
  isPsPlantNameValid,
  isPlantApprovalNumberFormatValid
} from "../orchestration.service";
import { isEmpty } from "lodash";
import { containsEmoji } from '../../validators/emojiValidator';

export const initialState = {
  processingStatement: {
    catches: [{}],
    consignmentDescription: ''
  }
};

export default {

  "/create-processing-statement/:documentNumber/add-consignment-details": ({ data, errors }) => {
    if (!validateProductDescriptions(data.products, data.consignmentDescription)) {
      errors.consignmentDescription = "psConsignmentEnterConsignmentDescription";
    }
    return { errors };
  },

  "/create-processing-statement/:documentNumber/progress": ({ data, errors }) => {
    // Validate that all products have catches (not just description)
    const products = Array.isArray(data.products) ? data.products : [];
    const catches = Array.isArray(data.catches) ? data.catches : [];

    const hasDescriptionOnlyProduct = products.some((product: any) => {
      if (!product || typeof product !== 'object') return false;

      // Check if product has at least a description
      const hasDescription = product.description || product.productDescription;

      // Check if product has catches by looking for catches with matching productId
      const productCatches = catches.filter((c: any) => c.productId === product.id);
      const hasCatches = productCatches.length > 0;

      // Product is invalid if it has description but no catches
      return hasDescription && !hasCatches;
    });

    if (hasDescriptionOnlyProduct) {
      errors.products = "ccProgressPageProductDetailsRequired";
    }

    return { errors };
  },

  "/create-processing-statement/:documentNumber/add-consignment-details/:productIndex": async ({ data, errors, params }) => {
    const index = params.productIndex;
    const product = data.products[index];
    return await validateProductDescription(product, errors);
  },

  "/create-processing-statement/:documentNumber/add-catch-type": async ({ data, errors }) => {
    const index = 0;
    const ctch = data.catches[index];
    const speciesValidation = await validateSpeciesWithinCatchDetails(ctch, index, data.isNonJs, errors);
    return validateCatchType(ctch, index, speciesValidation.errors);
  },

  "/create-processing-statement/:documentNumber/add-catch-type/:catchIndex": async ({ data, errors, params }) => {
    const index = params.catchIndex;
    const ctch = data.catches[index];
    const speciesValidation = await validateSpeciesWithinCatchDetails(ctch, index, data.isNonJs, errors);
    return validateCatchType(ctch, index, speciesValidation.errors);
  },

  "/create-processing-statement/:documentNumber/add-catch-details/:productId": ({ data, errors, params }) => {
    const index = 0;
    const productId = params.productId;

    if (!data.catches?.[index]) {
      errors[`catches-${index}-species`] = 'psCatchCertificateDescription';
      return { errors };
    } else if (data.catches.filter((c) => c.productId === productId).length <= 0) {
      errors[`catches-${index}-species`] = 'psCatchCertificateDescription';
    }

    return { errors }
  },

  "/create-processing-statement/:documentNumber/add-catch-details/:productId/:catchIndex": async ({ data, errors, params, documentNumber, userPrincipal, contactId }) => {
    const index = params.catchIndex;
    const ctch = data.catches[index];
    const catchDetails = await validateCatchDetails(ctch, index, errors, documentNumber, userPrincipal, contactId);

    return validateCatchWeights(ctch, index, catchDetails.errors);
  },

  "/create-processing-statement/:documentNumber/add-catch-weights": ({ data, errors }) => {
    const index = 0;
    const ctch = data.catches[index];
    return validateCatchWeights(ctch, index, errors);
  },

  "/create-processing-statement/:documentNumber/add-catch-weights/:catchIndex": ({ data, errors, params }) => {
    const index = params.catchIndex;
    const ctch = data.catches[index];
    return validateCatchWeights(ctch, index, errors);
  },

  "/create-processing-statement/:documentNumber/add-health-certificate": ({ data, errors }) => {
    if (!data.healthCertificateNumber || validateWhitespace(data.healthCertificateNumber)) {
      errors.healthCertificateNumber = "psAddHealthCertificateErrorNullHealthCertificateNumber";
    }
    if (!validateExportHealthCertificateFormat(data.healthCertificateNumber)) {
      errors.healthCertificateNumber = "psAddHealthCertificateErrorFormatHealthCertificateNumber";
    }

    if (!data.healthCertificateDate || data.healthCertificateDate === "") {
      errors.healthCertificateDate = "psAddHealthCertificateErrorHealthCertificateDate";
    } else if (!validateDate(data.healthCertificateDate)) {
      errors.healthCertificateDate = "psAddHealthCertificateErrorRealDateHealthCertificateDate";
    } else if (validateMaximumFutureDate(data.healthCertificateDate)) {
      data.healthCertificateDate = cleanDate(data.healthCertificateDate);
    } else {
      errors.healthCertificateDate = "psAddHealthCertificateErrorMaxDaysHealthCertificateDate";
      data.healthCertificateDate = cleanDate(data.healthCertificateDate);
    }
    return { errors };
  },

  "/create-processing-statement/:documentNumber/catch-added": ({ data, currentUrl, errors }) => {
    const addAnotherCatch = data.addAnotherCatch;
    if (!addAnotherCatch || addAnotherCatch === "" || addAnotherCatch === "notset") {
      errors.addAnotherCatch = 'ccLandingTypeSelectOption';
      return { errors, next: currentUrl };
    }

    if (addAnotherCatch.toLowerCase() === "yes") {
      return { errors, next: `/create-processing-statement/add-catch-details/${data.catches.length}` };
    }
    return { errors, next: `/create-processing-statement/add-processing-plant-details` };
  },

  "/create-processing-statement/:documentNumber/add-processing-plant": ({ data, errors }) => {
    if (data.isNonJs) {
      if (!data.plantName || validateWhitespace(data.plantName)) {
        errors.plantName = "psAddProcessingPlantAddressErrorNullPlantName";
      }
      if (!data.plantApprovalNumber || validateWhitespace(data.plantApprovalNumber)) {
        errors.plantApprovalNumber = "psAddProcessingPDErrorPlantApprovalNumber";
      }
      return { errors };
    }

    const validation = validateProcessingPlant(data.plantName, data.plantApprovalNumber, 'plantName');

    if (validation.isError) {
      errors.processingPlant = validation.error.message;
    }

    data.dateOfAcceptance = today();

    return { errors };
  },

  "/create-processing-statement/:documentNumber/add-processing-plant-details": ({ data, errors }) => {
    addProcessingPlantAddressErrors(data, errors);

    if (!data.personResponsibleForConsignment || validateWhitespace(data.personResponsibleForConsignment)) {
      errors['personResponsibleForConsignment'] = "psAddProcessingPDErrorPersonResponsibleForConsignment";
    } else if (containsEmoji(data.personResponsibleForConsignment)) {
      errors['personResponsibleForConsignment'] = "emojiCharactersNotPermitted";
    } else if (isInvalidLength(data.personResponsibleForConsignment, MIN_PERSON_RESPONSIBLE_LENGTH, MAX_PERSON_RESPONSIBLE_LENGTH)) {
      errors['personResponsibleForConsignment'] = "psAddProcessingPDErrorPersonResponsibleForConsignmentLength";
    } else if (!validatePersonResponsibleForConsignmentFormat(data.personResponsibleForConsignment)) {
      errors['personResponsibleForConsignment'] = "psAddProcessingPDErrorResponsibleValidation";
    }

    if (!data.plantApprovalNumber || validateWhitespace(data.plantApprovalNumber)) {
      errors['plantApprovalNumber'] = "psAddProcessingPDErrorPlantApprovalNumber";
    } else if (!isPlantApprovalNumberFormatValid(data.plantApprovalNumber)) {
      errors['plantApprovalNumber'] = "psAddProcessingPDFormatErrorPlantApprovalNumber";
    }

    return { errors };
  },

  "/create-processing-statement/:documentNumber/add-processing-plant-address": ({ data, errors }) => {

    if (!data.plantAddressOne && !data.plantAddressTwo && !data.plantTownCity && !data.plantPostcode) errors['plantAddressOne'] = "psAddProcessingPlantAddressErrorAddress";
    else {
      if (!data.plantAddressOne || validateWhitespace(data.plantAddressOne)) errors['plantAddressOne'] = "Enter the building and street (address line 1 of 2)";
      else if (containsEmoji(data.plantAddressOne)) errors['plantAddressOne'] = "emojiCharactersNotPermitted";
      if (!data.plantTownCity || validateWhitespace(data.plantTownCity)) errors['plantTownCity'] = "Enter the town or city";
      else if (containsEmoji(data.plantTownCity)) errors['plantTownCity'] = "emojiCharactersNotPermitted";
      if (!data.plantPostcode || validateWhitespace(data.plantPostcode)) errors['plantPostcode'] = "Enter the postcode";
    }

    data.dateOfAcceptance = today();
    return { errors };
  },
}

function addProcessingPlantAddressErrors(data, errors) {
  if (!data.plantName || validateWhitespace(data.plantName)) {
    errors['plantName'] = "psAddProcessingPlantAddressErrorNullPlantName";
  } else if (containsEmoji(data.plantName)) {
    errors['plantName'] = "emojiCharactersNotPermitted";
  } else if (data.plantName.length > MAX_PLANT_NAME_LENGTH) {
    errors['plantName'] = "psAddProcessingPlantAddressErrorMaxLimitPlantName";
  } else if (!isPsPlantNameValid(data.plantName)) {
    errors['plantName'] = "psAddProcessingPlantAddressErrorFormatPlantName";
  }
}

export function validateCatchType(ctch: any, index: number, errors: any) {
  if (ctch.catchCertificateType === undefined) {
    errors[`catches-${index}-catchCertificateType`] = 'psAddCatchTypeErrorSelectCatchCertificateType';
  } else if (!['uk', 'non_uk'].includes(ctch.catchCertificateType)) {
    errors[`catches-${index}-catchCertificateType`] = 'psAddCatchTypeErrorCatchCertificateTypeInvalid';
  }

  return { errors };
}

export async function validateSpeciesWithinCatchDetails(ctch: any, index: number, isNonJs: boolean, errors: any) {
  const refUrl = applicationConfig.getReferenceServiceUrl();

  if (isNonJs && isEmpty(ctch.species)) {
    errors = addCommonCatchDetailsError(errors);
    setCatchFieldsUndefined(ctch);
    return { errors };
  } else if (isNonJs) {
    // Try to see if what the user typed partially matches any secies
    const speciesMatchError = await validateSpeciesWithSuggestions(ctch.species, refUrl);
    if (speciesMatchError.isError) {
      if (speciesMatchError.error.message === "Incorect FAO code or Species name") {
        errors[`catches-${index}-product`] = 'psAddCatchDetailsErrorIncorrectFaoOrSpecies';
      } else if (speciesMatchError.error.message === "Results match fewer than 5") {
        const speciesError = speciesMatchError as SpeciesSuggestionError
        errors[`catches-${index}-product`] = {
          translation: 'psAddCatchDetailsErrorSpeciesSuggestion',
          possibleMatches: speciesError.resultList
        };
      }
      setCatchFieldsUndefined(ctch);
    }
  } else {
    const anyError = await validateSpeciesName(ctch.species, ctch.scientificName, refUrl);
    if (anyError.isError) {
      errors = addCommonCatchDetailsError(errors);
      setCatchFieldsUndefined(ctch);
    }
  }

  return { errors };
}

function addCommonCatchDetailsError(errors: any) {
  errors[`catches-species`] = 'psAddCatchDetailsErrorEnterTheFAOCodeOrSpeciesName';
  return errors;
}

function setCatchFieldsUndefined(ctch: any) {
  ctch.species = undefined;
  ctch.scientificName = undefined;
}

export async function validateCatchDetails(ctch: any, index: number, errors: any, documentNumber: string, userPrincipal: string, contactId: string) {
  validateSpeciesInput(ctch, index, errors);
  if (!errors[`catches-${index}-species`]) {
    await validateSpeciesAgainstReferenceData(ctch, index, errors);
  }
  validateCatchType(ctch, index, errors);
  await validateIssuingCountryForNonUKCatch(ctch, index, errors);
  await validateCatchCertificateNumber(ctch, index, errors, documentNumber, userPrincipal, contactId);
  validateCatchCertificateCommodityCode(ctch, index, errors);

  return { errors };
}

function validateCatchCertificateCommodityCode(ctch: any, index: number, errors: any) {
  if (!ctch.speciesCommodityCode || validateWhitespace(ctch.speciesCommodityCode)) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorEnterSpeciesCommodityCode';
  } else if (!/^\d+$/.test(ctch.speciesCommodityCode.trim().replaceAll(/\s/g, ''))) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorValidSpeciesCommodityCode';
  } else if (ctch.speciesCommodityCode.trim().replaceAll(/\s/g, '').length < MIN_COMMODITY_CODE_LENGTH) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorSpeciesCommodityCodeMinLength';
  } else if (ctch.speciesCommodityCode.trim().replaceAll(/\s/g, '').length > MAX_COMMODITY_CODE_LENGTH) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorSpeciesCommodityCodeMaxLength';
  } else if (!/^\d+$/.test(ctch.speciesCommodityCode.trim().replaceAll(/\s/g, ''))) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorValidSpeciesCommodityCode';
  }
}

async function validateSpeciesAgainstReferenceData(ctch: any, index: number, errors: any) {
  const refUrl = applicationConfig.getReferenceServiceUrl();
  const anyError = await validateSpeciesName(ctch.species, ctch.scientificName, refUrl);
  if (anyError.isError) {
    errors[`catches-${index}-species`] = 'psAddCatchDetailsErrorEnterTheFAOCodeOrSpeciesName';
  }
}

function validateSpeciesInput(ctch: any, index: number, errors: any) {
  // Validate that both species and speciesCode are present
  // species: user-selected value from dropdown
  // speciesCode: FAO code extracted from the species string (only populated when selecting from dropdown)
  // This ensures users can only select from the dropdown and cannot enter free text
  if (!ctch.species || validateWhitespace(ctch.species) ||
    !ctch.speciesCode || validateWhitespace(ctch.speciesCode)) {
    errors[`catches-${index}-species`] = 'psAddCatchDetailsErrorEnterTheFAOCodeOrSpeciesName';
  }
}

async function validateIssuingCountryForNonUKCatch(ctch: any, index: number, errors: any) {
  if (ctch.catchCertificateType !== 'non_uk') {
    return;
  }
  const country: ICountry = typeof ctch.issuingCountry === 'string'
    ? { officialCountryName: ctch.issuingCountry, isoCodeAlpha2: undefined, isoCodeAlpha3: undefined, isoNumericCode: undefined }
    : ctch.issuingCountry;
  const countryValidation = await validateCountriesName(country, applicationConfig.getReferenceServiceUrl(), 'issuingCountry');
  if (countryValidation.isError) {
    errors[`catches-${index}-issuingCountry`] = 'psAddCatchDetailsErrorEnterIssuingCountry';
  }
}

async function validateCatchCertificateNumber(ctch: any, index: number, errors: any, documentNumber: string, userPrincipal: string, contactId: string) {
  if (!ctch.catchCertificateNumber || validateWhitespace(ctch.catchCertificateNumber)) {
    errors[`catches-${index}-catchCertificateNumber`] = 'psAddCatchDetailsErrorEnterTheCatchCertificateNumber';
    return;
  }

  if (!validateCCNumberFormat(ctch.catchCertificateNumber)) {
    errors[`catches-${index}-catchCertificateNumber`] = 'psAddCatchDetailsErrorCCNumberMustOnlyContain';
    return;
  }

  if (ctch.catchCertificateType === 'uk') {
    await validateUKCatchCertificateNumber(ctch, index, errors, documentNumber, userPrincipal, contactId);
  } else if (ctch.catchCertificateType === 'non_uk') {
    validateNonUKCatchCertificateNumber(ctch, index, errors);
  }
}

async function validateUKCatchCertificateNumber(ctch: any, index: number, errors: any, documentNumber: string, userPrincipal: string, contactId: string) {
  if (!validateUKCCNumberFormat(ctch.catchCertificateNumber)) {
    errors[`catches-${index}-catchCertificateNumber`] = 'psAddCatchDetailsErrorUKCCNumberFormatInvalid';
    return;
  }

  const isDocumentValid = await validateCompletedDocument(ctch.catchCertificateNumber, userPrincipal, contactId, documentNumber);
  if (!isDocumentValid) {
    errors[`catches-${index}-catchCertificateNumber`] = 'psAddCatchDetailsErrorUKCCNumberNotExist';
    return;
  }

  const isSpeciesValid = await validateSpecies(ctch.catchCertificateNumber, ctch.species, ctch.speciesCode, userPrincipal, contactId, documentNumber);
  if (!isSpeciesValid) {
    errors[`catches-${index}-species`] = 'psAddCatchDetailsErrorUKCCSpeciesMissing';
    return;
  }

  const isCommodityCodeValid = await validateCommodityCodeOnDocument(ctch.catchCertificateNumber, ctch.speciesCommodityCode, userPrincipal, contactId, documentNumber);
  if (!isCommodityCodeValid) {
    errors[`catches-${index}-speciesCommodityCode`] = 'psAddCatchDetailsErrorUKCCCommodityCodeMissing';
  }
}

function validateNonUKCatchCertificateNumber(ctch: any, index: number, errors: any) {
  if (!validateNonUKCCNumberCharLimit(ctch.catchCertificateNumber)) {
    errors[`catches-${index}-catchCertificateNumber`] = 'psAddCatchDetailsErrorNonUKCCNumberCharLimit';
  }
}

export function validateCatchWeights(ctch: any, index: number, errors: any) {
  // Validate totalWeightLanded only for non-UK catch certificates
  if (ctch.catchCertificateType !== 'uk') {
    validateCatchWeightsTotalWeightErrors(ctch, index, errors);
  }

  if (!ctch.exportWeightBeforeProcessing) {
    errors[`catches-${index}-exportWeightBeforeProcessing`] = 'psAddCatchWeightsErrorEnterExportWeightInKGBeforeProcessing';
  } else if (ctch.exportWeightBeforeProcessing <= 0) {
    errors[`catches-${index}-exportWeightBeforeProcessing`] = 'psAddCatchWeightsErrorExportWeightGreaterThanNullBeforeProcessing';
  } else if (!isPositiveNumberWithTwoDecimals(ctch.exportWeightBeforeProcessing)) {
    errors[`catches-${index}-exportWeightBeforeProcessing`] = 'psAddCatchWeightsErrorEnterExportWeightMaximum2DecimalBeforeProcessing';
  } else if (ctch.totalWeightLanded && ctch.exportWeightBeforeProcessing > Number.parseFloat(ctch.totalWeightLanded)) {
    errors[`catches-${index}-exportWeightBeforeProcessing`] = 'psAddCatchWeightsErrorEnterExportWeightInKGBeforeProcessingMoreThanTotalWeight'
  } else {
    (ctch.exportWeightBeforeProcessing = numberAsString(ctch.exportWeightBeforeProcessing));
  }

  if (!ctch.exportWeightAfterProcessing) {
    errors[`catches-${index}-exportWeightAfterProcessing`] = 'psAddCatchWeightsErrorEnterExportWeightInKGAfterProcessing';
  } else if (ctch.exportWeightAfterProcessing <= 0) {
    errors[`catches-${index}-exportWeightAfterProcessing`] = 'psAddCatchWeightsErrorExportWeightGreaterThanNullAfterProcessing';
  } else if (isPositiveNumberWithTwoDecimals(ctch.exportWeightAfterProcessing)) {
    (ctch.exportWeightAfterProcessing = numberAsString(ctch.exportWeightAfterProcessing));
  } else {
    errors[`catches-${index}-exportWeightAfterProcessing`] = 'psAddCatchWeightsErrorEnterExportWeightMaximum2DecimalAfterProcessing';
  }

  if (
    !errors[`catches-${index}-exportWeightAfterProcessing`] &&
    !errors[`catches-${index}-exportWeightBeforeProcessing`] &&
    Number.parseFloat(ctch.exportWeightAfterProcessing) > Number.parseFloat(ctch.exportWeightBeforeProcessing)
  ) {
    errors[`catches-${index}-exportWeightAfterProcessing`] = 'psAddCatchWeightsErrorExportWeightAfterProcessingExceedsBeforeProcessing';
  }

  return { errors };
}

function validateCatchWeightsTotalWeightErrors(ctch, index, errors) {
  if (!ctch.totalWeightLanded) {
    errors[`catches-${index}-totalWeightLanded`] = 'psAddCatchWeightsErrorEnterTotalWeightLandedInKG';
  } else if (ctch.totalWeightLanded <= 0) {
    errors[`catches-${index}-totalWeightLanded`] = 'psAddCatchWeightsErrorTotalWeightGreaterThanNull';
  } else if (isPositiveNumberWithTwoDecimals(ctch.totalWeightLanded)) {
    (ctch.totalWeightLanded = numberAsString(ctch.totalWeightLanded));
  } else {
    errors[`catches-${index}-totalWeightLanded`] = 'psAddCatchWeightsErrorEnterTotalWeightMaximum2Decimal';
  }
}

export async function validateProductDescription(product: any, errors: any) {
  if (!product.description || validateWhitespace(product.description)) {
    errors['consignmentDescription'] = 'psAddProductDescriptionError'
  } else if (isInvalidLength(product.description, 0, 50)) {
    errors['consignmentDescription'] = 'psAddProductDescriptionCharacterError'
  } else if (containsEmoji(product.description)) {
    errors['consignmentDescription'] = "emojiCharactersNotPermitted";
  }

  if (!product.commodityCode || validateWhitespace(product.commodityCode) || (await validateCommodityCode(product.commodityCode, applicationConfig.getReferenceServiceUrl())).isError === true) {
    errors['commodityCode'] = 'psAddProductCommodityCodeError'
  }

  return { errors };
}

