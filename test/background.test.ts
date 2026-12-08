import { sinon, preferencesTestSet, expect, nextTick, loadBackground, Background } from './setup';
import { OnBeforeRequestResult, Tab } from '~/types';

preferencesTestSet.map(preferences => {
  describe(`preferences: ${JSON.stringify(preferences)}`, () => {
    it('should register event listeners', async () => {
      const { browser, tmp: background } = await loadBackground({
        initialize: false,
        preferences,
      });
      sinon.stub(background.runtime, 'onStartup');
      sinon.stub(background.runtime, 'onMessage');
      sinon.stub(background.commands, 'onCommand');
      sinon.stub(background.contextmenu, 'onClicked');
      sinon.stub(background.contextmenu, 'windowsOnFocusChanged');
      sinon.stub(background.tabs, 'onCreated');
      sinon.stub(background.tabs, 'onUpdated');
      sinon.stub(background.tabs, 'onRemoved');
      sinon.stub(background.tabs, 'onActivated');
      sinon.stub(background.container, 'createTabInTempContainer');
      sinon.stub(background.request, 'webRequestOnBeforeRequest');
      await background.initialize();

      browser.browserAction.onClicked.addListener.yield();
      background.container.createTabInTempContainer.should.have.been.calledOnce;

      browser.contextMenus.onClicked.addListener.yield();
      background.contextmenu.onClicked.should.have.been.calledOnce;

      browser.commands.onCommand.addListener.yield();
      background.commands.onCommand.should.have.been.calledOnce;

      browser.runtime.onStartup.addListener.should.have.been.calledOnce;
      browser.runtime.onMessage.addListener.should.have.been.calledOnce;

      browser.windows.onFocusChanged.addListener.yield();
      background.contextmenu.windowsOnFocusChanged.should.have.been.calledOnce;

      browser.tabs.onCreated.addListener.yield();
      background.tabs.onCreated.should.have.been.calledOnce;

      browser.tabs.onUpdated.addListener.yield();
      background.tabs.onUpdated.should.have.been.calledOnce;

      browser.tabs.onRemoved.addListener.yield();
      background.tabs.onRemoved.should.have.been.calledOnce;

      browser.tabs.onActivated.addListener.yield();
      background.tabs.onActivated.should.have.been.calledOnce;

      browser.webRequest.onBeforeRequest.addListener.yield();
      background.request.webRequestOnBeforeRequest.should.have.been.calledOnce;
    });

    it('should have registered a container cleanup interval', async () => {
      const { tmp: background, clock } = await loadBackground({
        initialize: false,
        preferences,
      });
      sinon.stub(background.cleanup, 'cleanup');
      await background.initialize();
      clock.tick(600000);
      background.cleanup.cleanup.should.have.been.calledOnce;
    });

    describe('should catch early requests', () => {
      it('wait for tmp to initialize, blocking the request until initialize', async () => {
        const { tmp: background, browser } = await loadBackground({
          initialize: false,
          preferences,
        });
        sinon.stub(background.request, 'webRequestOnBeforeRequest');

        browser.tabs._create({ url: 'https://example.com' });
        await nextTick();
        background.request.webRequestOnBeforeRequest.should.not.have.been.called;

        await background.initialize();
        background.request.webRequestOnBeforeRequest.should.have.been.called;
      });

      it('wait for tmp to initialize, blocking the request until timeout and dont block the next requests anymore', async () => {
        const { tmp: background, browser } = await loadBackground({
          initialize: false,
          preferences,
        });

        const webRequestOnBeforeRequestStub = sinon.stub(background.request, 'webRequestOnBeforeRequest');
        browser.tabs._create({ url: 'https://example.com' });
        await nextTick();
        webRequestOnBeforeRequestStub.should.not.have.been.called;

        await background.initialize();

        webRequestOnBeforeRequestStub.should.have.been.called;
        webRequestOnBeforeRequestStub.resetHistory();

        await browser.tabs._create({ url: 'https://example.com' });
        webRequestOnBeforeRequestStub.should.have.been.called;
      });
    });

    describe('initialize should sometimes reload already open Tab in Temporary Container', () => {
      if (!preferences.automaticMode.active || preferences.automaticMode.newTab === 'navigation') {
        return;
      }

      it('one open about:home should reopen in temporary container', async () => {
        const { browser } = await loadBackground({
          preferences,
          beforeCtor: async (browser): Promise<void> => {
            await browser.tabs._create({ url: 'about:home' });
          },
        });

        browser.contextualIdentities.create.should.have.been.calledOnce;
        browser.tabs.remove.should.have.been.calledOnce;
      });

      it('one open tab not in the default container should not reopen in temporary container', async () => {
        const { browser } = await loadBackground({
          preferences,
          beforeCtor: async (browser): Promise<void> => {
            await browser.tabs._create({
              url: 'about:home',
              cookieStoreId: 'firefox-container-1',
            });
          },
        });

        browser.contextualIdentities.create.should.not.have.been.called;
      });
    });

    describe('tabs loading about:home or about:newtab in the default container', () => {
      if (!preferences.automaticMode.active || preferences.automaticMode.newTab === 'navigation') {
        return;
      }
      it('should reopen about:home in temporary container', async () => {
        const { browser } = await loadBackground({ preferences });
        await browser.tabs._create({ url: 'about:home' });
        browser.tabs.create.should.have.been.calledOnce;
      });

      it('should reopen about:newtab in temporary container', async () => {
        const { browser } = await loadBackground({ preferences });
        await browser.tabs._create({ url: 'about:newtab' });
        browser.tabs.create.should.have.been.calledOnce;
      });

      describe('split view tabs (Firefox 149+)', () => {
        it('should not reopen about:newtab in a split view (splitViewId > 0)', async () => {
          const { browser, tmp: background } = await loadBackground({ preferences });
          const tab: Tab = {
            id: 99,
            url: 'about:newtab',
            cookieStoreId: 'firefox-default',
            windowId: 1,
            index: 1,
            highlighted: false,
            active: true,
            pinned: false,
            incognito: false,
            splitViewId: 42,
          };
          await background.tabs.onCreated(tab);
          browser.tabs.create.should.not.have.been.called;
        });

        it('should reopen about:newtab when splitViewId is -1 (not in split view)', async () => {
          const { browser, tmp: background } = await loadBackground({ preferences });
          const tab: Tab = {
            id: 98,
            url: 'about:newtab',
            cookieStoreId: 'firefox-default',
            windowId: 1,
            index: 1,
            highlighted: false,
            active: true,
            pinned: false,
            incognito: false,
            splitViewId: -1,
          };
          await background.tabs.onCreated(tab);
          browser.tabs.create.should.have.been.calledOnce;
        });

        it('should reopen about:newtab when splitViewId is undefined (older Firefox)', async () => {
          const { browser, tmp: background } = await loadBackground({ preferences });
          const tab: Tab = {
            id: 97,
            url: 'about:newtab',
            cookieStoreId: 'firefox-default',
            windowId: 1,
            index: 1,
            highlighted: false,
            active: true,
            pinned: false,
            incognito: false,
          };
          await background.tabs.onCreated(tab);
          browser.tabs.create.should.have.been.calledOnce;
        });
      });
    });

    describe('requests in a home tab that gets reopened in a temporary container', () => {
      if (!preferences.automaticMode.active || preferences.automaticMode.newTab === 'navigation') {
        return;
      }

      const url = 'https://example.com';
      let bg: Background, homeTab: Tab;
      beforeEach(async () => {
        bg = await loadBackground({ preferences });
        homeTab = bg.helper.fakeTab({ id: 1, url: 'about:home' });
      });

      const request = (): Promise<OnBeforeRequestResult> =>
        bg.helper.request({ tabId: homeTab.id, tabUrl: homeTab.url, url, createsTabId: 2 });

      it('should only open one tab if the request comes first', async () => {
        const requestPromise = request();
        await bg.tmp.tabs.onCreated(homeTab);

        expect(await requestPromise).to.deep.equal({ cancel: true });
        bg.browser.tabs.create.should.have.been.calledOnce;
        bg.browser.tabs.create.should.have.been.calledWithMatch({ url });
        bg.browser.tabs.remove.should.have.been.calledOnceWith(homeTab.id);
      });

      it('should load the request in the new tab if reopening comes first', async () => {
        const reopenPromise = bg.tmp.tabs.onCreated(homeTab);
        expect(await request()).to.deep.equal({ cancel: true });
        await reopenPromise;

        bg.browser.tabs.create.should.have.been.calledOnce;
        bg.browser.tabs.update.should.have.been.calledOnceWith(2, { url });
        bg.browser.tabs.remove.should.have.been.calledOnceWith(homeTab.id);
      });

      it('should still isolate the request if reopening fails', async () => {
        sinon.stub(bg.tmp.container, 'reloadTabInTempContainer').onFirstCall().rejects(new Error('failed')).callThrough();
        const reopenPromise = bg.tmp.tabs.onCreated(homeTab).catch(() => undefined);
        expect(await request()).to.deep.equal({ cancel: true });
        await reopenPromise;

        bg.browser.tabs.update.should.not.have.been.called;
        bg.browser.tabs.create.should.have.been.calledOnce;
        bg.browser.tabs.create.should.have.been.calledWithMatch({ url });
      });

      it('should leave the request to Multi-Account Containers if the url is assigned', async () => {
        bg.tmp.management.addons.get('@testpilot-containers')!.enabled = true;
        bg.browser.runtime.sendMessage.resolves({ userContextId: '1', neverAsk: false });
        const reopenPromise = bg.tmp.tabs.onCreated(homeTab);
        expect(await request()).to.be.undefined;
        await reopenPromise;

        bg.browser.tabs.update.should.not.have.been.called;
      });
    });

    describe('tabs loading URLs in default-container', () => {
      if (!preferences.automaticMode.active) {
        return;
      }
      let bg: Background;
      beforeEach(async () => {
        bg = await loadBackground({ preferences });
        await bg.browser.tabs._create({ url: 'https://example.com' });
      });

      it('should reopen the Tab in temporary container', async () => {
        bg.browser.contextualIdentities.create.should.have.been.calledOnce;
        bg.browser.tabs.create.should.have.been.calledOnce;
      });

      describe('split view navigation (Firefox 149+)', () => {
        it('should not reload into temp container when tab is in split view', async () => {
          const { browser, tmp: background } = await loadBackground({ preferences });
          const splitTab: Tab = {
            id: 55,
            url: 'https://example.com',
            cookieStoreId: 'firefox-default',
            windowId: 1,
            index: 1,
            highlighted: false,
            active: true,
            pinned: false,
            incognito: false,
            splitViewId: 7,
          };
          browser.tabs.get.withArgs(55).resolves(splitTab);

          const fakeRequest = {
            requestId: 'split-req-1',
            tabId: 55,
            url: 'https://example.com',
            method: 'GET',
            type: 'main_frame' as browser.webRequest.ResourceType,
            timeStamp: Date.now(),
            frameId: 0,
            parentFrameId: -1,
            thirdParty: false,
            cookieStoreId: 'firefox-default',
            urlClassification: { firstParty: [], thirdParty: [] },
          };
          await background.request.handleRequest(fakeRequest as any);

          browser.contextualIdentities.create.should.not.have.been.called;
          browser.tabs.create.should.not.have.been.called;
        });

        it('should reload into temp container when splitViewId is -1', async () => {
          const { browser, tmp: background } = await loadBackground({ preferences });
          const tab: Tab = {
            id: 56,
            url: 'https://example.com',
            cookieStoreId: 'firefox-default',
            windowId: 1,
            index: 1,
            highlighted: false,
            active: true,
            pinned: false,
            incognito: false,
            splitViewId: -1,
          };
          browser.tabs.get.withArgs(56).resolves(tab);

          const fakeRequest = {
            requestId: 'split-req-2',
            tabId: 56,
            url: 'https://example.com',
            method: 'GET',
            type: 'main_frame' as browser.webRequest.ResourceType,
            timeStamp: Date.now(),
            frameId: 0,
            parentFrameId: -1,
            thirdParty: false,
            cookieStoreId: 'firefox-default',
            urlClassification: { firstParty: [], thirdParty: [] },
          };
          await background.request.handleRequest(fakeRequest as any);

          browser.contextualIdentities.create.should.have.been.calledOnce;
        });
      });
    });

    describe('tabs requesting something in non-default and non-temporary containers', () => {
      it('should not be interrupted', async () => {
        const { browser } = await loadBackground({ preferences });
        await browser.tabs._create({
          url: 'https://example.com',
          cookieStoreId: 'firefox-container-1',
        });

        browser.contextualIdentities.create.should.not.have.been.called;
        browser.tabs.create.should.not.have.been.called;
        browser.tabs.remove.should.not.have.been.called;
      });
    });

    describe('tabs requesting a previously clicked url in a temporary container', () => {
      if (!preferences.automaticMode.active) {
        return;
      }

      let tab: Tab | undefined;
      let webExtension: Background;
      beforeEach(async () => {
        webExtension = await loadBackground({ preferences });
        webExtension.tmp.storage.local.preferences.isolation.global.mouseClick.middle.action = 'always';

        tab = (await webExtension.helper.createTmpTab({
          url: 'https://notexample.com',
        })) as Tab;

        const url = 'https://example.com';
        await webExtension.helper.clickLink(url, tab);

        await webExtension.browser.tabs._create({
          url: 'https://example.com',
          openerTabId: tab?.id,
          cookieStoreId: tab?.cookieStoreId,
        });
      });

      it('should open in a new temporary container', async () => {
        webExtension.browser.contextualIdentities.create.should.have.been.calledOnce;
        webExtension.browser.tabs.create.should.have.been.calledOnce;
        webExtension.browser.tabs.remove.should.have.been.calledOnce;
      });

      describe('follow-up request', () => {
        beforeEach(async () => {
          webExtension.helper.resetHistory();
          await webExtension.browser.tabs._create({
            url: 'https://example.com',
            openerTabId: tab?.id,
            cookieStoreId: tab?.cookieStoreId,
          });
        });

        it('should not trigger reopening in temporary container', () => {
          webExtension.browser.contextualIdentities.create.should.not.have.been.called;
          webExtension.browser.tabs.create.should.not.have.been.called;
        });
      });
    });

    describe('state for clicked links', async () => {
      it('should be cleaned up', async () => {
        const bg = await loadBackground({
          preferences,
        });
        bg.tmp.storage.local.preferences.isolation.global.mouseClick.middle.action = 'always';

        const tab = (await bg.browser.tabs._create({
          url: 'https://notexample.com',
        })) as Tab;

        const url = 'https://example.com';
        await bg.helper.clickLink(url, tab);
        expect(bg.tmp.mouseclick.isolated[url]).to.exist;

        bg.clock.tick(1500);
        await new Promise(process.nextTick);
        expect(bg.tmp.mouseclick.isolated).to.deep.equal({});
      });
    });

    describe('runtime.onMessage savePreferences', () => {
      it('should save the given preferences to storage.local', async () => {
        const { tmp: background, browser } = await loadBackground({
          preferences,
        });
        const fakeMessage = {
          method: 'savePreferences',
          payload: {
            preferences: {
              ...background.storage.local.preferences,
              automaticMode: true,
            },
          },
        };
        await background.runtime.onMessage(fakeMessage, {});
        browser.storage.local.set.should.have.been.calledWithMatch({
          preferences: {
            automaticMode: true,
          },
        });
      });
    });

    describe('commands', () => {
      describe('New Temporary Container Tab', () => {
        it('should open a new temporary container tab', async () => {
          const { browser } = await loadBackground({ preferences });
          browser.commands.onCommand.addListener.yield('new_temporary_container_tab');
          await nextTick();
          browser.tabs.create.should.have.been.called;
        });
      });

      describe('New No Container Tab', () => {
        it('should open a new no container tab', async () => {
          const { tmp: _background, browser } = await loadBackground({
            preferences,
          });
          browser.commands.onCommand.addListener.yield('new_no_container_tab');
          await nextTick();
          browser.tabs.create.should.have.been.calledWith({
            url: 'about:blank',
          });
        });
      });

      describe('New No Container Window Tab', () => {
        it('should open a new no container window', async () => {
          const { tmp: _background, browser } = await loadBackground({
            preferences,
          });
          browser.commands.onCommand.addListener.yield('new_no_container_window_tab');
          await nextTick();
          browser.windows.create.should.have.been.calledWith({
            url: 'about:blank',
          });
        });
      });

      describe('New Deletes History Container Tab', () => {
        it('should open a new deletes history container tab', async () => {
          const { tmp: background, browser } = await loadBackground({
            preferences,
          });
          background.permissions.history = true;
          browser.commands.onCommand.addListener.yield('new_no_history_tab');
          await nextTick();
          browser.tabs.create.should.have.been.called;
          browser.contextualIdentities.create.should.have.been.calledWithMatch({
            name: sinon.match('-deletes-history'),
          });
        });
      });

      describe('New Same Container Tab', () => {
        it('should open a new same container tab', async () => {
          const { tmp: _background, browser } = await loadBackground({
            preferences,
          });
          const container = await browser.contextualIdentities.create({});
          await browser.tabs._create({
            cookieStoreId: container.cookieStoreId,
          });
          browser.commands.onCommand.addListener.yield('new_same_container_tab');
          await nextTick();
          browser.tabs.create.should.have.been.calledWithMatch({
            cookieStoreId: container.cookieStoreId,
          });
        });
      });

      describe('Toggle Isolation', () => {
        it('should toggle active isolation to false', async () => {
          const { tmp: background, browser } = await loadBackground({
            preferences,
          });
          browser.commands.onCommand.addListener.yield('toggle_isolation');
          await nextTick();
          background.storage.local.isolation.active.should.equal(false);
        });
        it('should toggle active isolation back to true', async () => {
          const { tmp: background, browser } = await loadBackground({
            preferences,
          });
          // First toggle to false
          browser.commands.onCommand.addListener.yield('toggle_isolation');
          await nextTick();
          // Then toggle back to true
          browser.commands.onCommand.addListener.yield('toggle_isolation');
          await nextTick();
          background.storage.local.isolation.active.should.equal(true);
        });
      });
    });

    describe('Reuse container number', () => {
      if (!preferences.automaticMode.active || preferences.automaticMode.newTab === 'navigation') {
        return;
      }

      it('should work when multiple tabs are opened', async () => {
        const { tmp: background, browser } = await loadBackground({ preferences });
        background.storage.local.preferences.container.removal = 0;
        background.storage.local.preferences.container.numberMode = 'reuse';

        // Create 5 about:newtab tabs (parallel is fine; we'll wait for containers)
        await Promise.all(Array.from({ length: 5 }).map(() => browser.tabs._create({ url: 'about:newtab' })));

        // Wait until 5 temp containers are registered in storage
        const { waitForTempContainers } = await import('./wait');
        await waitForTempContainers(background, 5);

        const tabs = await browser.tabs.query({});
        const tempTabs = tabs.filter((tab: Tab) => tab.cookieStoreId !== 'firefox-default');
        tempTabs.length.should.equal(5);

        const identities = (await Promise.all(tempTabs.map((t: Tab) => browser.contextualIdentities.get(t.cookieStoreId)))).filter(
          Boolean
        ) as any[];
        identities.length.should.equal(5);
        // Sort by numeric suffix of the tmp name to make ordering deterministic
        const sorted = identities.sort((a, b) => Number(a.name.replace('tmp', '')) - Number(b.name.replace('tmp', '')));
        sorted.forEach((ci, idx) => ci.name.should.equal(`tmp${idx + 1}`));

        // Remove the first (tmp1) and create a new one -> should reuse 1
        const tmp1Tab = tempTabs.find((t: Tab) => /firefox-container-1$/.test(t.cookieStoreId)) || tempTabs[0];
        await browser.tabs.remove(tmp1Tab.id);
        await browser.tabs._create({ url: 'about:newtab' });
        await waitForTempContainers(background, 5); // still 5 after reuse
        const reused = await browser.contextualIdentities.get((await browser.tabs.create.lastCall.returnValue).cookieStoreId);
        reused!.name.should.equal('tmp1');

        // Next new tab should allocate tmp6
        await browser.tabs._create({ url: 'about:newtab' });
        await waitForTempContainers(background, 6);
        const sixth = await browser.contextualIdentities.get((await browser.tabs.create.lastCall.returnValue).cookieStoreId);
        sixth!.name.should.equal('tmp6');
      });

      it('should reuse the number of a container deleted outside of TC (issue #80)', async () => {
        const { tmp: background, browser } = await loadBackground({ preferences });
        background.storage.local.preferences.container.numberMode = 'reuse';

        await Promise.all(Array.from({ length: 3 }).map(() => browser.tabs._create({ url: 'about:newtab' })));

        const { waitForTempContainers } = await import('./wait');
        await waitForTempContainers(background, 3);

        const tabs = await browser.tabs.query({});
        const tempTabs = tabs.filter((tab: Tab) => tab.cookieStoreId !== 'firefox-default');
        const tmp2Tab = tempTabs.find((t: Tab) => /firefox-container-2$/.test(t.cookieStoreId)) || tempTabs[1];

        // Simulate the user deleting tmp2 directly through Firefox's container
        // settings (i.e. without going through TC's own tab/container removal flow).
        await browser.contextualIdentities.remove(tmp2Tab.cookieStoreId);
        browser.contextualIdentities.onRemoved.addListener.yield({
          contextualIdentity: { cookieStoreId: tmp2Tab.cookieStoreId },
        });
        await nextTick();

        background.storage.local.tempContainers.should.not.have.property(tmp2Tab.cookieStoreId);
        background.storage.local.tempContainersNumbers.should.not.include(2);

        await browser.tabs._create({ url: 'about:newtab' });
        await waitForTempContainers(background, 3);
        const created = await browser.contextualIdentities.get((await browser.tabs.create.lastCall.returnValue).cookieStoreId);
        created!.name.should.equal('tmp2');
      });
    });
  });
});
