import {generateDemo} from './fixtures.mjs';
const z=generateDemo();
console.log(JSON.stringify({profile:'lts.private-reproducible-fictional-fixture/1',
 public:z.public,current:z.current,signed:z.signed,expected_installation:z.installed.id},null,2));
