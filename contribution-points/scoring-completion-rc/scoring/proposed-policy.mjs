import {ASSAYS,isSubstantiveAssay,validateDomain} from './assays.mjs';
import {categoryContract} from './category-contracts.mjs';
import {FINITE_OBLIGATIONS} from './finite-obligations.mjs';
import {MATHEMATICAL_COMPARATORS,mathematicalMaximum} from './mathematical-comparators.mjs';
import {EXECUTION_ASSAYS,executionMaximum} from './execution-comparators.mjs';
import {REVIEW_ASSAYS} from './review-comparators.mjs';
import {hash,need} from './wire.mjs';

export const ADDITIVE_POLICY_VERSION='additive-marginal-v2';
export const CATEGORY_ADDITIVE='category-additive-marginal-v1';
export const CATEGORY_NONLINEAR='category-nonlinear-challenger-v1';
export const SUBSTANTIVE_ADDITIVE='category-additive-marginal-v2';
export const SUBSTANTIVE_NONLINEAR='category-nonlinear-challenger-v2';
export const CATEGORY_POLICY_VERSIONS=Object.freeze([CATEGORY_ADDITIVE,CATEGORY_NONLINEAR,SUBSTANTIVE_ADDITIVE,SUBSTANTIVE_NONLINEAR]);
export const defaultCategoryPolicy=frame=>isSubstantiveAssay(frame.assay)?SUBSTANTIVE_ADDITIVE:CATEGORY_ADDITIVE;

// Every pair defines distinct, deliberately fictional index units within the
// frame. Neither equality nor difference of coefficients implies exchange.
const familyAnchors=Object.freeze({
 'mathematical-progress':[5,3],
 'transfer-reuse':[4,3],
 'negative-correction':[3,2],
 'assurance':[2,3],
 'programme-service':[5,4],
 'efficiency':[3,7],
});

function admittedMaximum(frame){
 if(frame.assay==='registered-squares/v1')return frame.domain.max-frame.domain.minimum+1;
 if(frame.assay==='matched-search/v1')return frame.domain.input.indexOf(frame.domain.target);
 if(frame.assay==='finite-bound/v1')return frame.domain.obligation.priorBound-frame.domain.obligation.domain.at(-1)**2;
 if(Object.hasOwn(FINITE_OBLIGATIONS,frame.assay))return 1;
 if(Object.hasOwn(REVIEW_ASSAYS,frame.assay))return 1;
 if(Object.hasOwn(EXECUTION_ASSAYS,frame.assay))return executionMaximum(frame);
 if(Object.hasOwn(MATHEMATICAL_COMPARATORS,frame.assay))return mathematicalMaximum(frame);
 return frame.domain.tasks.length;
}

export function categoryProposal(frame,version=defaultCategoryPolicy(frame),{from='0',until='100'}={}){
 const current=version===SUBSTANTIVE_ADDITIVE||version===SUBSTANTIVE_NONLINEAR;
 const category=categoryContract(frame);
 need(category.priced,'category-remains-recognized-unpriced:'+frame.category);
 need(CATEGORY_POLICY_VERSIONS.includes(version)&&(current||!isSubstantiveAssay(frame.assay)),'wrong-category-policy-version');
 validateDomain(frame.assay,frame.domain,frame.category);
 if(frame.category==='F03')need(frame.domain.tasks.length===1,'category-requires-one-exact-lookup-context');
 const measuredMaximum=admittedMaximum(frame);
 // V1 preserves its recorded reference envelope. V2 uses the whole exact
 // admissible measured population and has no separate filing or problem cap.
 need(Number.isSafeInteger(measuredMaximum)&&measuredMaximum>=0,'invalid-category-reference-range');
 const upper=current?Math.max(1,measuredMaximum):Math.min(12,measuredMaximum);
 need(upper>0,'no-positive-range-for-category-reference');
 const [n,d]=familyAnchors[category.family];
 const nonlinear=version===CATEGORY_NONLINEAR||version===SUBSTANTIVE_NONLINEAR;
 const expected={linear:String(n),quadratic:String(nonlinear?n:0),denominator:String(nonlinear?2*d:d)};
 const contract={version,category:frame.category,assay:frame.assay,...ASSAYS[frame.assay],...expected,
  reference:category.reference,calibration:'fictional-only-no-cross-frame-exchange',
  ...(current&&{supportedRange:'full-enrolled-measurement-domain'})};
 return {version,from,until,methodology:hash('category-reference-methodology',contract),
  base:{lo:'0',hi:String(upper),...expected,anchorRef:hash('category-reference-anchor',
   {contract,domain:frame.domain,baseline:frame.baseline??null,upper})},tail:null,scale:'100'};
}

// The artificial 7/3 reference compares mechanisms on exact fictional units.
// The admissible frame bounds the measure, and does not set a problem's budget.
export function additiveProposal(frame,{from='0',until='100'}={}){
 validateDomain(frame.assay,frame.domain,frame.category);
 const {family,unit,aggregation,better}=ASSAYS[frame.assay];
 const contract={assay:frame.assay,family,unit,aggregation,better,linear:'7',quadratic:'0',denominator:'3'};
 let upperMeasure;
 if(frame.assay==='registered-squares/v1'){
  upperMeasure=frame.domain.max-frame.domain.minimum+1;
 }else if(frame.assay==='matched-search/v1'){
  upperMeasure=frame.domain.input.length-1;
 }else{
  upperMeasure=frame.domain.tasks.length;
 }
 const {linear,quadratic,denominator}=contract;
 return {
  version:ADDITIVE_POLICY_VERSION,from,until,
  methodology:hash('reference-benefit-methodology',contract),
  base:{lo:'0',hi:String(upperMeasure),linear,quadratic,denominator,
   anchorRef:hash('enrolled-reference-benefit-anchor',{contract,domain:frame.domain,baseline:frame.baseline??null})},
  tail:null,scale:'100'
 };
}
