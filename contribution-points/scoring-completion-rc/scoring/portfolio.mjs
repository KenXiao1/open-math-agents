import {admit,resolveSupport} from './evidence.mjs';
import {scoreAdmitted,compareApprovedPolicies} from './valuation.mjs';
import {basics} from './wire.mjs';
export const DEFAULT_POLICY='nonlinear-challenger-v1';
export const hold=(e)=>({...basics,status:'HOLD',reason:String(e.message??e),recognized:false,unpriced:true,quotes:[],support:[]});
// trustedInstallation is an already configured local capability, never part of a candidate packet.
export const prepareLocalFrame=(packet,trustedInstallation)=>admit(packet,trustedInstallation);
// This continuation is only called by the isolated Python/Node supervisor, not exported as a trust ingress.
// Native support output is accepted as process-local evidence at the anonymous-pipe boundary.
export function finishLocalFrame(admitted,trustedInstallation,measuredByFrozenSupport,mode,selector){
 try{
  const accepted=resolveSupport(admitted.approved,measuredByFrozenSupport);
  const x=mode==='portfolio'
   ?scoreAdmitted(admitted,accepted,trustedInstallation,selector??(admitted.categoryReference?undefined:DEFAULT_POLICY))
   :compareApprovedPolicies(admitted,accepted,trustedInstallation);
  admitted.assertCurrent();
  return admitted.categoryReference?{...x,category:admitted.frame.category}:x;
 }catch(e){return hold(e);}
}
