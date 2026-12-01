import { diveWriteRequest } from '../../../../../test/support/dive-write-request';
import { requestConsistencyErrors } from './request-consistency';

const SITE_ID = '01900000-0000-7000-8000-0000000000aa';
const OTHER_ID = '01900000-0000-7000-8000-0000000000bb';

describe('requestConsistencyErrors', () => {
  it('accepts matching ids, whatever their case', () => {
    const request = diveWriteRequest({ event: { siteId: SITE_ID }, site: { id: SITE_ID } });
    const upper = { ...request, site: { ...request.site, id: SITE_ID.toUpperCase() } };

    expect(requestConsistencyErrors(upper, request.event.id.toUpperCase())).toEqual({});
  });

  it('reports an event site that is not the site of the request', () => {
    const request = diveWriteRequest({ event: { siteId: SITE_ID }, site: { id: OTHER_ID } });

    expect(requestConsistencyErrors(request)).toEqual({ 'event.siteId': ['matches-site'] });
  });

  it('reports an event id that is not the id of the route', () => {
    expect(requestConsistencyErrors(diveWriteRequest(), OTHER_ID)).toEqual({
      'event.id': ['matches-route'],
    });
  });
});

describe('requestConsistencyErrors: fields of a dive proposal (D80)', () => {
  const details = {
    locality: null,
    region: null,
    area: null,
    latitude: null,
    longitude: null,
    type: null,
  };
  const member = {
    id: '01900000-0000-7000-8000-0000000000b1',
    firstName: 'Lucas',
    lastName: 'Bernard',
    levelCode: null,
    linkedDiverId: '01900000-0000-7000-8000-0000000000d1',
  };

  it('accepts details and a link on new contacts, and a proposal on a creation', () => {
    const request = diveWriteRequest({
      site: { isNew: true, details },
      buddies: [{ ...member, isNew: true }],
      fromShareId: '01900000-0000-7000-8000-0000000000cc',
    });

    expect(requestConsistencyErrors(request)).toEqual({});
  });

  it('refuses details on an existing site, a link on an existing contact, a proposal on a PUT', () => {
    const request = diveWriteRequest({
      site: { isNew: false, details },
      buddies: [{ ...member, isNew: false }],
      fromShareId: '01900000-0000-7000-8000-0000000000cc',
    });

    expect(requestConsistencyErrors(request, request.event.id)).toEqual({
      'site.details': ['new-only'],
      'buddies.0.linkedDiverId': ['new-only'],
      fromShareId: ['create-only'],
    });
  });

  it('lets an older front send none of them (D73)', () => {
    expect(
      requestConsistencyErrors(diveWriteRequest({ site: { isNew: false, details: null } })),
    ).toEqual({});
  });
});
