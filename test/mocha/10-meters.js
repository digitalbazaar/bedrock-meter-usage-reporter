/*!
 * Copyright (c) 2021-2026 Digital Bazaar, Inc.
 */
import * as bedrock from '@bedrock/core';
import * as database from '@bedrock/mongodb';
import {cleanDB, createMeter} from '../helpers.js';
import {AbortController} from 'abort-controller';
import delay from 'delay';
import {getAppIdentity} from '@bedrock/app-identity';
import {meters} from '@bedrock/meter-usage-reporter';
import sinon from 'sinon';

import {OperationUsageCache} from '@bedrock/meter-usage-reporter';

const meterService = `${bedrock.config.server.baseUri}/meters`;

describe('meters.upsert()', () => {
  beforeEach(() => {
    // configure usage aggregator for webkms and edv meters
    meters.setAggregator({serviceType: 'webkms', handler: () => {
      return {storage: 0};
    }});
    meters.setAggregator({serviceType: 'edv', handler: () => {
      return {storage: 0};
    }});
  });
  it('should register a meter', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };

    const {data} = await createMeter({meter, invocationSigner});

    let res;
    let err;
    try {
      res = await meters.upsert(
        {id: `${meterService}/${data.meter.id}`, serviceType: 'webkms'});
    } catch(e) {
      err = e;
    }
    should.exist(res);
    should.not.exist(err);
    res.meter.id.should.equal(`${meterService}/${data.meter.id}`);
  });
  it('should replace limits only when supplied', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };
    const {data} = await createMeter({meter, invocationSigner});
    const id = `${meterService}/${data.meter.id}`;
    const serviceType = 'webkms';

    await meters.upsert({id, serviceType});
    const collection = database.collections['meter-usage-reporter-meter'];
    const {meter: registered} = await collection.findOne({'meter.id': id});
    registered.limits.should.have.keys(['compute', 'storage']);
    registered.limits.compute.should.equal(-1);
    registered.limits.storage.should.equal(-1);

    const limits = {
      operations: 180,
      storage: 150,
      attenuations: {webkms: {kmsModules: ['test-kms']}}
    };
    await meters.upsert({id, serviceType, limits});
    await meters.upsert({id, serviceType});
    const {meter: restricted} = await meters.get({id});
    restricted.limits.compute.should.equal(180);
    restricted.limits.storage.should.equal(150);
    const {kmsModules} = restricted.limits.attenuations.webkms;
    kmsModules.length.should.equal(1);
    kmsModules[0].should.equal('test-kms');

    const updatedLimits = {compute: 0, operations: 180, storage: 150};
    let res;
    let err;
    try {
      res = await meters.upsert({
        id,
        serviceType,
        limits: updatedLimits
      });
    } catch(e) {
      err = e;
    }
    should.exist(res);
    should.not.exist(err);
    res.meter.id.should.equal(id);

    const {meter: updated} = await meters.get({id});
    updated.limits.should.have.keys(['compute', 'storage']);
    updated.limits.compute.should.equal(0);
    updated.limits.storage.should.equal(150);
  });
  it('should throw error if "AGGREGATORS" does not contain given "serviceType"',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };

      const {data} = await createMeter({meter, invocationSigner});
      const serviceTypeNotInAggregrator = 'x';
      let res;
      let err;
      try {
        res = await meters.upsert({
          id: `${meterService}/${data.meter.id}`,
          serviceType: serviceTypeNotInAggregrator
        });
      } catch(e) {
        err = e;
      }
      should.not.exist(res);
      should.exist(err);
      err.message.should.equal('Unknown service type "x".');
    });
  it('should throw error if meter service endpoint "id" is not allowed.',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };

      const {data} = await createMeter({meter, invocationSigner});

      let res;
      let err;
      // Use a meterService endpoint that is not allowed
      const meterServiceNotInAllowList = `https://localhost:5000`;
      try {
        res = await meters.upsert({
          id: `${meterServiceNotInAllowList}/${data.meter.id}`,
          serviceType: 'webkms'
        });
      } catch(e) {
        err = e;
      }
      should.not.exist(res);
      should.exist(err);
      err.name.should.equal('NotAllowedError');
      err.details.url.should.equal(
        `${meterServiceNotInAllowList}/${data.meter.id}`);
      err.details.httpStatusCode.should.equal(403);
      err.message.should.equal('Meter service endpoint ' +
      `"${meterServiceNotInAllowList}/${data.meter.id}" not allowed.`);
    });
});

describe('meters.get()', () => {
  beforeEach(() => {
    // configure usage aggregator for webkms and edv meters
    meters.setAggregator({serviceType: 'webkms', handler: () => {
      return {storage: 0};
    }});
    meters.setAggregator({serviceType: 'edv', handler: () => {
      return {storage: 0};
    }});
  });
  it('should get meter record by ID', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };
    const {data} = await createMeter({meter, invocationSigner});
    // insert meter
    const {meter: meterInfo} = await meters.upsert({
      id: `${meterService}/${data.meter.id}`,
      controller,
      serviceType: 'edv'
    });
    const {id: meterId} = meterInfo;

    let res;
    let err;
    try {
      res = await meters.get({id: meterId});
    } catch(e) {
      err = e;
    }
    should.exist(res);
    should.not.exist(err);
    should.exist(res.meter);
    res.meter.should.be.an('object');
    res.meter.id.should.equal(meterId);
    res.meter.controller.should.equal(controller);
    res.meter.serviceType.should.equal('edv');
    should.exist(res.meter.unreported);
    res.meter.unreported.should.be.an('object');
    res.meter.unreported.should.have.key('compute');
    res.meter.unreported.compute.should.equal(0);
  });
  it('should throw error when getting meter record that is not in database',
    async () => {
      const meterNotInDatabase = `${meterService}/xyz`;
      let res;
      let err;
      try {
        res = await meters.get({id: meterNotInDatabase});
      } catch(e) {
        err = e;
      }
      should.not.exist(res);
      should.exist(err);
      err.name.should.equal('NotFoundError');
      err.details.id.should.equal(`${meterService}/xyz`);
      err.details.httpStatusCode.should.equal(404);
      err.message.should.equal('Meter record not found.');
    });
});

describe('meters.hasAvailable()', () => {
  beforeEach(() => {
    // configure usage aggregator for webkms and edv meters
    meters.setAggregator({serviceType: 'webkms', handler: () => {
      return {storage: 0};
    }});
    meters.setAggregator({serviceType: 'edv', handler: () => {
      return {storage: 0};
    }});
  });
  it('checks usage against what is available for new meter', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };
    const {data} = await createMeter({meter, invocationSigner});
    // do not insert meter, treat as new
    const meterId = `${meterService}/${data.meter.id}`;

    // stub response from server using limits for meter
    const {ZCAP_CLIENTS} = meters._getZcapClients();
    const zcapClient = ZCAP_CLIENTS.get('webkms');
    const stub = sinon.stub(zcapClient, 'read').callsFake(() => {
      return {
        data: {
          // should get converted to full ID in `hasAvailable()`
          id: data.meter.id,
          controller: data.meter.controller,
          disabled: false,
          limits: {
            operations: 180,
            storage: 150,
            attenuations: {webkms: {kmsModules: ['test-kms']}}
          },
          usage: {compute: 0, storage: 0},
          serviceId: zcapClient.id
        }
      };
    });

    // resources to check against what's available
    const resources = {
      compute: 80,
      storage: 50
    };
    let res;
    let err;
    try {
      res = await meters.hasAvailable({
        id: meterId,
        serviceType: 'webkms',
        resources
      });
    } catch(e) {
      err = e;
    } finally {
      stub.restore();
    }
    should.not.exist(err);
    should.exist(res);
    should.exist(res.meter);
    res.meter.should.be.an('object');
    res.meter.id.should.equal(meterId);
    res.meter.controller.should.equal(controller);
    const {limits, usage} = res.meter;
    should.exist(limits);
    limits.should.be.an('object');
    limits.should.have.keys(['storage', 'compute', 'attenuations']);
    limits.compute.should.equal(180);
    limits.storage.should.equal(150);
    const {kmsModules} = limits.attenuations.webkms;
    kmsModules.length.should.equal(1);
    kmsModules[0].should.equal('test-kms');
    const {meter: {limits: storedLimits}} = await meters.get({id: meterId});
    storedLimits.should.have.keys(['storage', 'compute', 'attenuations']);
    storedLimits.compute.should.equal(180);
    storedLimits.storage.should.equal(150);
    const {kmsModules: storedKmsModules} = storedLimits.attenuations.webkms;
    storedKmsModules.length.should.equal(1);
    storedKmsModules[0].should.equal('test-kms');
    should.exist(usage);
    usage.should.be.an('object');
    usage.should.have.keys(['storage', 'compute', 'available']);
    usage.compute.should.equal(0);
    usage.storage.should.equal(0);
    usage.available.should.be.an('object');
    usage.available.should.have.keys(['storage', 'compute', 'operations']);
    usage.available.compute.should.equal(180);
    usage.available.operations.should.equal(usage.available.compute);
    usage.available.storage.should.equal(150);
    should.exist(res.hasAvailable);
    res.hasAvailable.should.be.a('boolean');
    res.hasAvailable.should.equal(true);
  });
  it('checks usage against what is available for existing meter', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      },
      limits: {compute: 180, storage: 150}
    };
    const {data} = await createMeter({meter, invocationSigner});
    // insert meter
    const {meter: {id: meterId}} = await meters.upsert({
      id: `${meterService}/${data.meter.id}`,
      controller,
      serviceType: 'webkms',
      limits: {compute: 180, storage: 150}
    });
    // add usage
    const operationUsageCache = new OperationUsageCache();
    operationUsageCache.use({id: meterId, compute: 20, storage: 10});
    await operationUsageCache.flush();

    // stub response from server using limits for meter
    const {ZCAP_CLIENTS} = meters._getZcapClients();
    const zcapClient = ZCAP_CLIENTS.get('webkms');
    const stub = sinon.stub(zcapClient, 'read').callsFake(() => {
      return {
        data: {
          // should get converted to full ID in `hasAvailable()`
          id: data.meter.id,
          controller: data.meter.controller,
          disabled: false,
          limits: {compute: 180, storage: 150},
          usage: {compute: 0, storage: 0},
          serviceId: zcapClient.id
        }
      };
    });

    // resources to check against what's available
    const resources = {
      compute: 80,
      storage: 50
    };
    let res;
    let err;
    try {
      res = await meters.hasAvailable({
        id: meterId,
        serviceType: 'webkms',
        resources
      });
    } catch(e) {
      err = e;
    } finally {
      stub.restore();
    }
    should.exist(res);
    should.not.exist(err);
    should.exist(res.meter);
    res.meter.should.be.an('object');
    res.meter.id.should.equal(meterId);
    should.exist(res.meter.controller);
    // should be backfilled by call to `hasAvailable`
    res.meter.controller.should.equal(controller);
    const {limits, usage} = res.meter;
    should.exist(limits);
    limits.should.be.an('object');
    limits.should.have.keys(['storage', 'compute']);
    limits.compute.should.equal(180);
    limits.storage.should.equal(150);
    should.exist(usage);
    usage.should.be.an('object');
    usage.should.have.keys(['storage', 'compute', 'available']);
    usage.compute.should.equal(20);
    usage.storage.should.equal(10);
    usage.available.should.be.an('object');
    usage.available.should.have.keys(['storage', 'compute', 'operations']);
    usage.available.compute.should.equal(160);
    usage.available.storage.should.equal(140);
    should.exist(res.hasAvailable);
    res.hasAvailable.should.be.a('boolean');
    res.hasAvailable.should.equal(true);
  });
  it('checks usage and backfills controller and limits', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      },
      limits: {compute: -1, storage: -1}
    };
    const {data} = await createMeter({meter, invocationSigner});
    // insert meter
    const {meter: {id: meterId}} = await meters.upsert({
      id: `${meterService}/${data.meter.id}`,
      serviceType: 'webkms'
    });

    // stub response from server using limits for meter
    const {ZCAP_CLIENTS} = meters._getZcapClients();
    const zcapClient = ZCAP_CLIENTS.get('webkms');
    const stub = sinon.stub(zcapClient, 'read').callsFake(() => {
      return {
        data: {
          // should get converted to full ID in `hasAvailable()`
          id: data.meter.id,
          controller: data.meter.controller,
          disabled: false,
          limits: {compute: 180, storage: 150},
          usage: {compute: 20, storage: 10},
          serviceId: zcapClient.id
        }
      };
    });

    // resources to check against what's available
    const resources = {
      compute: 80,
      storage: 50
    };
    let legacyDenied;
    let res;
    let err;
    try {
      res = await meters.hasAvailable({
        id: meterId,
        serviceType: 'webkms',
        resources
      });
      legacyDenied = await meters.hasAvailable({
        id: meterId,
        serviceType: 'webkms',
        resources: {operations: 181}
      });
    } catch(e) {
      err = e;
    } finally {
      stub.restore();
    }
    should.exist(res);
    should.not.exist(err);
    should.exist(res.meter);
    res.meter.should.be.an('object');
    res.meter.id.should.equal(meterId);
    should.exist(res.meter.controller);
    // should be backfilled by call to `hasAvailable`
    res.meter.controller.should.equal(controller);
    const {limits, usage} = res.meter;
    should.exist(limits);
    limits.should.be.an('object');
    limits.should.have.keys(['storage', 'compute']);
    limits.compute.should.equal(180);
    limits.storage.should.equal(150);
    should.exist(usage);
    usage.should.be.an('object');
    usage.should.have.keys(['storage', 'compute', 'available']);
    // no usage recorded yet
    usage.compute.should.equal(0);
    usage.storage.should.equal(0);
    usage.available.should.be.an('object');
    usage.available.should.have.keys(['storage', 'compute', 'operations']);
    usage.available.compute.should.equal(180);
    usage.available.storage.should.equal(150);
    should.exist(res.hasAvailable);
    res.hasAvailable.should.be.a('boolean');
    res.hasAvailable.should.equal(true);
    should.exist(legacyDenied);
    legacyDenied.hasAvailable.should.equal(false);
  });
  it('checks usage and backfills controller and limits', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      },
      limits: {compute: -1, storage: -1}
    };
    const {data} = await createMeter({meter, invocationSigner});
    // insert meter
    const {meter: {id: meterId}} = await meters.upsert({
      id: `${meterService}/${data.meter.id}`,
      controller,
      serviceType: 'webkms',
      limits: {compute: -1, storage: -1}
    });

    // stub response from server using limits for meter
    const {ZCAP_CLIENTS} = meters._getZcapClients();
    const zcapClient = ZCAP_CLIENTS.get('webkms');
    const stub = sinon.stub(zcapClient, 'read').callsFake(() => {
      return {
        data: {
          // should get converted to full ID in `hasAvailable()`
          id: data.meter.id,
          controller: data.meter.controller,
          disabled: false,
          limits: {compute: 180, storage: 150},
          usage: {compute: 20, storage: 10},
          serviceId: zcapClient.id
        }
      };
    });

    try {
      // resources to check against what's available
      const resources = {
        compute: 80,
        storage: 50
      };
      let res;
      let err;
      try {
        res = await meters.hasAvailable({
          id: meterId,
          serviceType: 'webkms',
          resources
        });
      } catch(e) {
        err = e;
      }
      should.exist(res);
      should.not.exist(err);
      should.exist(res.meter);
      res.meter.should.be.an('object');
      res.meter.id.should.equal(meterId);
      should.exist(res.meter.controller);
      res.meter.controller.should.equal(controller);
      const {limits, usage} = res.meter;
      should.exist(limits);
      limits.should.be.an('object');
      limits.should.have.keys(['storage', 'compute']);
      limits.compute.should.equal(180);
      limits.storage.should.equal(150);
      should.exist(usage);
      usage.should.be.an('object');
      usage.should.have.keys(['storage', 'compute', 'available']);
      usage.compute.should.equal(0);
      usage.storage.should.equal(0);
      usage.available.should.be.an('object');
      usage.available.should.have.keys(['storage', 'compute', 'operations']);
      usage.available.compute.should.equal(180);
      usage.available.storage.should.equal(150);
      should.exist(res.hasAvailable);
      res.hasAvailable.should.be.a('boolean');
      res.hasAvailable.should.equal(true);

      // delay and check again -- afterwhich meter limits should be updated
      await delay(250);

      // resources to check against what's available
      {
        const resources = {
          compute: 80,
          storage: 50
        };
        let res;
        let err;
        try {
          res = await meters.hasAvailable({
            id: meterId,
            serviceType: 'webkms',
            resources
          });
        } catch(e) {
          err = e;
        }
        should.exist(res);
        should.not.exist(err);
        should.exist(res.meter);
        res.meter.should.be.an('object');
        res.meter.id.should.equal(meterId);
        should.exist(res.meter.controller);
        // should be backfilled by call to `hasAvailable`
        res.meter.controller.should.equal(controller);
        const {limits, usage} = res.meter;
        should.exist(limits);
        limits.should.be.an('object');
        limits.should.have.keys(['storage', 'compute']);
        limits.compute.should.equal(180);
        limits.storage.should.equal(150);
        should.exist(usage);
        usage.should.be.an('object');
        usage.should.have.keys(['storage', 'compute', 'available']);
        // no usage recorded yet
        usage.compute.should.equal(0);
        usage.storage.should.equal(0);
        usage.available.should.be.an('object');
        usage.available.should.have.keys(['storage', 'compute', 'operations']);
        usage.available.compute.should.equal(180);
        usage.available.storage.should.equal(150);
        should.exist(res.hasAvailable);
        res.hasAvailable.should.be.a('boolean');
        res.hasAvailable.should.equal(true);
      }
    } finally {
      stub.restore();
    }
  });
  it('uses local usage and limits until the remote limits are updated',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };
      const {data} = await createMeter({meter, invocationSigner});
      const id = `${meterService}/${data.meter.id}`;
      const serviceType = 'webkms';
      await meters.upsert({
        id, controller, serviceType, limits: {compute: 180, storage: 150}
      });
      const collection = database.collections['meter-usage-reporter-meter'];
      await collection.updateOne({'meter.id': id}, {
        $set: {'meta.created': Date.now() - 6 * 60 * 1000}
      });

      const {ZCAP_CLIENTS} = meters._getZcapClients();
      const zcapClient = ZCAP_CLIENTS.get(serviceType);
      let resolveRead;
      const pendingRead = new Promise(resolve => {
        resolveRead = resolve;
      });
      const stub = sinon.stub(zcapClient, 'read').returns(pendingRead);

      let allowed;
      let denied;
      let refreshed;
      let err;
      try {
        allowed = await meters.hasAvailable({
          id, serviceType, resources: {storage: 141}
        });
        denied = await meters.hasAvailable({
          id, serviceType, resources: {storage: 151}
        });
        resolveRead({
          data: {
            controller,
            limits: {compute: 180, storage: 160},
            usage: {compute: 0, storage: 10},
            serviceId: zcapClient.id
          }
        });
        await delay(250);
        refreshed = await meters.hasAvailable({
          id, serviceType, resources: {storage: 151}
        });
      } catch(e) {
        err = e;
      } finally {
        stub.restore();
      }
      should.not.exist(err);
      should.exist(allowed);
      allowed.hasAvailable.should.equal(true);
      should.exist(denied);
      denied.hasAvailable.should.equal(false);
      should.exist(refreshed);
      refreshed.hasAvailable.should.equal(true);
    });
  it('preserves legacy unlimited meter compatibility before refresh',
    async () => {
      const {id: controller} = getAppIdentity();
      const id = `${meterService}/legacy-unlimited`;
      const serviceType = 'webkms';
      const collection = database.collections['meter-usage-reporter-meter'];
      await collection.insertOne({
        meter: {
          id, controller, serviceType, disabled: false,
          limits: {operations: -1, storage: -1},
          usage: {operations: 0, storage: 0}
        },
        meta: {created: Date.now() - 6 * 60 * 1000}
      });

      const {ZCAP_CLIENTS} = meters._getZcapClients();
      const zcapClient = ZCAP_CLIENTS.get(serviceType);
      let resolveRead;
      const pendingRead = new Promise(resolve => {
        resolveRead = resolve;
      });
      const stub = sinon.stub(zcapClient, 'read').returns(pendingRead);
      try {
        const {hasAvailable} = await meters.hasAvailable({
          id, serviceType, resources: {storage: 1}
        });
        hasAvailable.should.equal(
          true, 'legacy unlimited meters must allow usage before refresh');
      } finally {
        resolveRead({data: {controller, serviceId: zcapClient.id}});
        stub.restore();
      }
    });
  it('should throw error on unexpected service type for new meter',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };
      const {data} = await createMeter({meter, invocationSigner});
      // do not insert meter to ensure remote end is checked
      const meterId = `${meterService}/${data.meter.id}`;

      // resources to check against what's available
      const resources = {
        storage: 50,
        compute: 80
      };

      let res;
      let err;
      try {
        res = await meters.hasAvailable({
          id: meterId,
          serviceType: 'not-a-configured-client',
          resources
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      should.not.exist(res);
      err.name.should.equal('NotAllowedError');
      err.details.url.should.equal(`${meterId}/usage`);
      err.details.httpStatusCode.should.equal(403);
      err.message.should.equal(
        'Expected meter service type "not-a-configured-client" is not ' +
        'a configured client.');
    });
  it('should throw error on expected service type for existing meter',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };
      const {data} = await createMeter({meter, invocationSigner});
      // insert meter
      const {meter: meterInfo} = await meters.upsert({
        id: `${meterService}/${data.meter.id}`,
        serviceType: 'webkms'
      });
      const {id: meterId} = meterInfo;

      // resources to check against what's available
      const resources = {
        storage: 50,
        compute: 80
      };

      let res;
      let err;
      try {
        res = await meters.hasAvailable({
          id: meterId,
          serviceType: 'not-a-configured-client',
          resources
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      should.not.exist(res);
      err.name.should.equal('DataError');
      err.details.httpStatusCode.should.equal(400);
      err.message.should.equal(
        'Expected meter service type "not-a-configured-client".');
    });
  it('should throw error if meter "serviceId" does not match "clientId"',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for edv service product
          id: 'urn:uuid:dbd15f08-ff67-11eb-893b-10bf48838a41'
        }
      };
      const {data} = await createMeter({meter, invocationSigner});
      // do not insert meter to ensure remote end is checked
      const meterId = `${meterService}/${data.meter.id}`;
      // resources to check against what's available
      const resources = {
        storage: 50,
        compute: 80
      };
      const {ZCAP_CLIENTS} = meters._getZcapClients();
      const zcapClient = ZCAP_CLIENTS.get('edv');

      // this test demonstrates that the client can handle a bad response
      // from the server, i.e., it doesn't have to rely on the server
      // doing the right thing.
      const stub = sinon.stub(zcapClient, 'read').callsFake(() => {
        const badResponseData = {
          serviceId: 'did:key:invalid-service-id'
        };
        return {data: badResponseData};
      });
      let res;
      let err;
      try {
        res = await meters.hasAvailable({
          id: meterId,
          serviceType: 'edv',
          resources
        });
      } catch(e) {
        err = e;
      } finally {
        stub.restore();
      }
      should.exist(err);
      should.not.exist(res);
      err.name.should.equal('NotAllowedError');
      err.message.should.equal(`Meter service ID "${err.details.serviceId}" ` +
        `does not match the client ID "${err.details.clientId}" configured ` +
        `for service type "edv".`);
      err.details.httpStatusCode.should.equal(403);
    });
});

describe('meters.setAggregator()', () => {
  beforeEach(() => {
    // configure usage aggregator for webkms and edv meters
    meters.setAggregator({serviceType: 'webkms', handler: () => {
      return {storage: 0};
    }});
    meters.setAggregator({serviceType: 'edv', handler: () => {
      return {storage: 0};
    }});
  });
  it('should throw error if aggregator has already been set for service type',
    async () => {
      let res;
      let err;
      try {
        res = await meters.setAggregator({
          serviceType: 'webkms',
          handler: () => {}
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      should.not.exist(res);
      err.message.should.equal(
        'Aggregator already set for service type "webkms".');
    });
});

describe('meters.reportEligibleSample()', () => {
  let REPORTER_ABORT_CONTROLLER;
  beforeEach(async () => {
    REPORTER_ABORT_CONTROLLER = new AbortController();
    // configure usage aggregator for webkms and edv meters
    meters.setAggregator({serviceType: 'webkms', handler: () => {
      return {storage: 0};
    }});
    meters.setAggregator({serviceType: 'edv', handler: () => {
      return {storage: 0};
    }});
    await cleanDB();
  });
  it('should return the correct number of eligible meters to report on',
    async () => {
      const {id: controller, keys} = getAppIdentity();
      const invocationSigner = keys.capabilityInvocationKey.signer();

      const meter = {
        controller,
        product: {
          // mock ID for webkms service product
          id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
        }
      };

      const {data} = await createMeter({meter, invocationSigner});
      await meters.upsert(
        {id: `${meterService}/${data.meter.id}`, serviceType: 'webkms'});

      const compute = 10;
      await meters.use(
        {id: `${meterService}/${data.meter.id}`, compute});

      const {signal} = REPORTER_ABORT_CONTROLLER;

      let result;
      let err;
      try {
        result = await meters.reportEligibleSample({signal});
      } catch(e) {
        err = e;
      }
      should.not.exist(err);
      should.exist(result);
      result.eligibleCount.should.equal(1);
    });
  it('should keep cumulative compute across reports', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      },
      limits: {compute: 10, storage: 20}
    };
    const {data} = await createMeter({meter, invocationSigner});
    const id = `${meterService}/${data.meter.id}`;
    const serviceType = 'webkms';
    await meters.upsert({id, serviceType});

    await meters.use({id, compute: 6, storage: 1});
    await meters._flushUseCache();
    await meters.reportEligibleSample();
    const {meter: first} = await meters.get({id});
    first.usage.compute.should.equal(6);
    first.usage.storage.should.equal(0);

    // make the meter eligible for a second report without waiting
    const collection = database.collections['meter-usage-reporter-meter'];
    await collection.updateOne({'meter.id': id}, {$set: {'meta.reported': 0}});

    await meters.use({id, compute: 4});
    await meters._flushUseCache();
    await meters.reportEligibleSample();

    const {meter: reported} = await meters.get({id});
    reported.unreported.compute.should.equal(0);
    reported.usage.compute.should.equal(10);
    const {hasAvailable} = await meters.hasAvailable({
      id, serviceType, resources: {compute: 1}, useCache: false
    });
    hasAvailable.should.equal(false);
  });
  it('should ignore legacy operations when compute is missing', async () => {
    const {id: controller} = getAppIdentity();
    const id = `${meterService}/legacy`;
    const serviceType = 'webkms';
    await meters.upsert({id, controller, serviceType});
    const collection = database.collections['meter-usage-reporter-meter'];
    await collection.updateOne({'meter.id': id}, {
      $set: {'meter.unreported': {operations: 1}, 'meta.touched': true}
    });

    const {ZCAP_CLIENTS} = meters._getZcapClients();
    const client = ZCAP_CLIENTS.get(serviceType);
    const read = sinon.stub(client, 'read').resolves({
      data: {
        controller, serviceId: client.id, sequence: 0,
        usage: {compute: 0, storage: 0}
      }
    });
    const write = sinon.stub(client, 'write').resolves({status: 204});
    try {
      await meters.reportEligibleSample();
      write.firstCall.args[0].json.meter.usage.compute.should.equal(0);
      const {meter} = await meters.get({id});
      meter.unreported.compute.should.equal(0);
    } finally {
      read.restore();
      write.restore();
    }
  });
  it('should not report if signal is aborted', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };

    const {data} = await createMeter({meter, invocationSigner});
    const meterId = `${meterService}/${data.meter.id}`;
    await meters.upsert({id: meterId, serviceType: 'webkms'});

    const compute = 10;
    await meters.use({id: meterId, compute});

    const {signal} = REPORTER_ABORT_CONTROLLER;
    // Set signal.aborted to true
    REPORTER_ABORT_CONTROLLER.abort();

    await meters.reportEligibleSample({signal});

    const collection = database.collections['meter-usage-reporter-meter'];
    let result;
    let err;
    try {
      result = await collection.findOne({'meter.id': meterId});
    } catch(e) {
      err = e;
    }
    should.not.exist(err);
    should.exist(result);
    result.meta.reported.should.equal(0);
  });
  it('should not report if there are no aggregrators', async () => {
    const {id: controller, keys} = getAppIdentity();
    const invocationSigner = keys.capabilityInvocationKey.signer();

    const meter = {
      controller,
      product: {
        // mock ID for webkms service product
        id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41'
      }
    };

    const {data} = await createMeter({meter, invocationSigner});
    const meterId = `${meterService}/${data.meter.id}`;
    await meters.upsert({id: meterId, serviceType: 'webkms'});

    const compute = 10;
    await meters.use({id: meterId, compute});

    const {signal} = REPORTER_ABORT_CONTROLLER;
    // reset aggregrators
    meters.resetAggregrators();

    await meters.reportEligibleSample({signal});

    const collection = database.collections['meter-usage-reporter-meter'];
    let result;
    let err;
    try {
      result = await collection.findOne({'meter.id': meterId});
    } catch(e) {
      err = e;
    }
    should.not.exist(err);
    should.exist(result);
    result.meta.reported.should.equal(0);
  });
});

describe('meters.__lockRecord()', () => {
  it('should return 0 if record does not exist', async () => {
    const nonExistingRecord = {
      meter: {
        id: 'https://localhost:18443/meters/z1A1WHsjMmHdWUruTEu5jRZYX'
      },
      meta: {
        reportLock: 0
      }
    };

    let result;
    let err;
    try {
      result = await meters._lockRecord({record: nonExistingRecord});
    } catch(e) {
      err = e;
    }
    should.not.exist(err);
    should.exist(result);
    result.should.equal(0);
  });
});
