const path = require('node:path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (_env, argv) => {
  const isProd = argv.mode === 'production';
  const disableHmr = process.env.DISABLE_HMR === 'true';

  return {
    mode: isProd ? 'production' : 'development',
    entry: './src/main.tsx',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'assets/js/[name].[contenthash:8].js' : 'app.js',
      publicPath: './',
      clean: true
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js', '.jsx']
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          exclude: /node_modules/,
          use: {
            loader: 'ts-loader',
            options: {
              transpileOnly: true
            }
          }
        },
        {
          test: /\.css$/,
          use: [
            MiniCssExtractPlugin.loader,
            'css-loader',
            {
              loader: 'postcss-loader',
              options: {
                postcssOptions: {
                  plugins: [require('@tailwindcss/postcss')]
                }
              }
            }
          ]
        }
      ]
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: './index.html',
        scriptLoading: 'defer'
      }),
      new MiniCssExtractPlugin({
        filename: isProd ? 'assets/css/[name].[contenthash:8].css' : 'styles.css'
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: path.resolve(__dirname, 'public'),
            to: path.resolve(__dirname, 'dist'),
            globOptions: {
              dot: true,
              ignore: ['**/.gitignore']
            },
            noErrorOnMissing: true
          }
        ]
      })
    ],
    devtool: isProd ? false : 'cheap-module-source-map',
    performance: {
      hints: false
    },
    devServer: {
      host: '0.0.0.0',
      port: Number(process.env.PORT) || 3000,
      allowedHosts: 'all',
      historyApiFallback: true,
      hot: !disableHmr,
      liveReload: !disableHmr,
      client: disableHmr ? false : { overlay: true },
      static: {
        directory: path.resolve(__dirname, 'public'),
        watch: !disableHmr
      }
    }
  };
};
