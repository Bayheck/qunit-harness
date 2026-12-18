var fs           = require('fs');
var path         = require('path');
var gulp         = require('gulp');
var babel        = require('gulp-babel');
var eslint       = require('gulp-eslint-new');
var webmake      = require('gulp-webmake');
var listBrowsers = require('testcafe-browser-tools').getInstallations;

gulp.task('clean', function () {
    return fs.promises.rm('lib', { recursive: true, force: true });
});

gulp.task('copy-vendor', gulp.series('clean', function copyVendor () {
    return gulp
        .src('vendor/**/*.*')
        .pipe(gulp.dest('lib/vendor'));
}));

gulp.task('lint', function () {
    return gulp
        .src([
            'src/**/*.js',
            'test/**/*.js',
            'Gulpfile.js',
            'eslint.config.js'
        ])
        .pipe(eslint())
        .pipe(eslint.format())
        .pipe(eslint.failAfterError());
});

function buildScripts () {
    return gulp
        .src(['src/**/*.js', '!src/**/*.mustache.js'])
        .pipe(babel())
        .pipe(gulp.dest('lib'));
}

function copyTemplates () {
    return gulp
        .src('src/**/*.mustache')
        .pipe(gulp.dest('lib'));
}

function buildScriptTemplates () {
    return gulp
        .src('src/**/*.mustache.js')
        .pipe(webmake())
        .pipe(gulp.dest('lib'));
}

gulp.task('build', gulp.series(
    gulp.parallel('lint', 'copy-vendor'),
    gulp.parallel(buildScripts, copyTemplates, buildScriptTemplates)
));

gulp.task('test', gulp.series('build', function startTestServer (done) {
    require('./test/index');

    done();
}));

gulp.task('saucelabs', gulp.series('build', function runSaucelabsTests (done) {
    var BROWSERS = [
        {
            platform:    'Windows 10',
            browserName: 'microsoftedge'
        },
        {
            platform:    'Windows 10',
            browserName: 'chrome'
        },
        {
            platform:    'Windows 10',
            browserName: 'firefox'
        },
        {
            platform:    'macOS 13',
            browserName: 'safari',
            version:     '16'
        },
        {
            platform:    'iOS',
            browserName: 'Safari',
            version:     '15.2',
            deviceName:  'iPhone Simulator'
        }
    ];

    var sauceLabsSettings = {
        username:  process.env.SAUCELABS_USERNAME,
        accessKey: process.env.SAUCELABS_ACCESS_KEY,
        build:     process.env.TRAVIS_JOB_ID || 'build',
        tags:      [process.env.TRAVIS_BRANCH || 'master'],
        browsers:  BROWSERS,
        name:      'qunit-harness qunit tests',
        timeout:   60
    };

    var tests = ['/test1-test.js', '/test2-test/index-test.js', '/dir1/test3-test.js']
        .map(function (item) {
            return path.join(__dirname, '/test/tests/fixtures', item)
        });

    var afterCallbackCalled = false;

    var after = function () {
        afterCallbackCalled = true;
    };

    var server = require('./test/index');

    function testsDone (err) {
        server.close();

        if (!err && !afterCallbackCalled)
            err = 'after callback was not called';

        done(err);
    }

    server
        .saucelabs(sauceLabsSettings)
        .tests(tests)
        .after(after)
        .run()
        .then(testsDone)
        .catch(testsDone);
}));

gulp.task('cli', gulp.series('build', function runCliTests (done) {
    listBrowsers().then(function (browsers) {
        var targetBrowsers = [
            { browserInfo: browsers['chrome'], browserName: 'chrome' },
            { browserInfo: browsers['firefox'], browserName: 'firefox' }
        ];

        var cliSettings = { browsers: targetBrowsers, timeout: 60 };

        var tests = ['/test1-test.js', '/test2-test/index-test.js', '/dir1/test3-test.js']
            .map(function (item) {
                return path.join(__dirname, '/test/tests/fixtures', item)
            });

        var afterCallbackCalled = false;

        var after = function () {
            afterCallbackCalled = true;
        };

        var server = require('./test/index');

        function testsDone (err) {
            server.close();

            if (!err && !afterCallbackCalled)
                err = 'after callback was not called';

            done(err);
        }

        server
            .cli(cliSettings)
            .tests(tests)
            .after(after)
            .run()
            .then(testsDone)
            .catch(testsDone);
    });
}));
