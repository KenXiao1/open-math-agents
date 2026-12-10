/** Reviewed closed fictional examples for mixed-epoch reconciliation. */
const rootSubject='fixture:completion-a01';
const catalogueSubject='fixture:completion-f03';
const lookup='fixture:guide-lookup';
const oldIndex='fixture:lost-old-index';
const index='fixture:canonical-proof-index';
const accepted='fixture:accepted-other-index';

function root(epoch,domain,allowed,witness,polarity='prove'){
 return {epoch,category:'A01',subject:rootSubject,domain:{obligation:{domain,allowed,modulus:5,polarity}},
  coordinate:'fixed-obligation',witness};
}
function catalogue(epoch,subject,before,protectedRows){
 const task={id:lookup,required:index,before,after:index,unaffectedBefore:protectedRows,unaffectedAfter:protectedRows};
 return {epoch,category:'F03',subject,domain:{tasks:[task]},coordinate:lookup,
  witness:{before,after:index,unaffectedBefore:protectedRows,unaffectedAfter:protectedRows}};
}
export const completionWitnesses={
 A01:root('completion',[2,4,7],[1,4],[[2,4],[4,1],[7,4]]),
 F03:catalogue('completion',catalogueSubject,oldIndex,[accepted]),
};
const dedup={lookup,required:index,prior:['fixture:another-catalogue-alias',index],protected:[accepted]};
export const versionedCases={
 'A01-versioned-equivalent':root('substantive',[2,4,7],[1,3,4],[[2,4],[4,1],[7,4]]),
 'A01-versioned-partial':root('substantive',[4,7,9],[1,4],[[4,1],[7,4],[9,1]]),
 'A01-versioned-residual':root('substantive',[9],[1],[[9,1]]),
 'A01-versioned-contradiction':root('substantive',[2,4,7],[4],[4,1],'disprove'),
 'F03-versioned-equivalent':catalogue('substantive',catalogueSubject,'fixture:another-stale-alias',
  [accepted,'fixture:accepted-control-extra']),
 'F02-versioned-equivalent':{epoch:'substantive',category:'F02',subject:catalogueSubject,domain:{obligation:dedup},
  coordinate:'fixed-obligation',witness:{lookup,before:dedup.prior,after:[index],protected:dedup.protected}},
 'F03-versioned-distinct':catalogue('substantive','fixture:independent-catalogue-service',oldIndex,[accepted]),
};
